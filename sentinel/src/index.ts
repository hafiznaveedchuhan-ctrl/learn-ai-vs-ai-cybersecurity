import { env, exports } from "cloudflare:workers";
import { LIMITS } from "./schemas/common.ts";
import { parseAlert } from "./normalise.ts";
import { quarantine, refusedList } from "./quarantine.ts";
import { auth } from "./auth/auth.ts";
import { consentPage, selectCompanyPage, signInPage } from "./auth/pages.ts";
import { mcpGate } from "./mcp/gate.ts";
import { bridgeHeaders, checkBridge } from "./ingest/bridge.ts";
import { keyFrom, ownerOf } from "./ingest/keys.ts";
import { alertKey, type AlertMessage } from "./queue/message.ts";
import { consume } from "./queue/consumer.ts";
import { sweepAll } from "./sweep.ts";
import type { WatchDesk } from "./watch/desk.ts";

export { WatchDesk } from "./watch/desk.ts";

// The company's watch desk. Its name comes from the verified company id only.
export function deskFor(orgId: string): DurableObjectStub<WatchDesk> {
	const ns = (exports as unknown as { WatchDesk: DurableObjectNamespace<WatchDesk> }).WatchDesk;
	return ns.get(ns.idFromName(`org:${orgId}`));
}

type QueueEnv = { ALERTS: Queue<AlertMessage> };

// Where /ingest sends each alert: the ALERTS queue. Tests point it at a list instead, then feed the consumer.
export const outbox = { send: (m: AlertMessage): Promise<unknown> => (env as unknown as QueueEnv).ALERTS.send(m) };

// A browser page may only call /mcp from a local test tool (MCP Inspector) or this Worker's own host.
function originAllowed(req: Request): boolean {
	const origin = req.headers.get("origin");
	if (!origin) return true;
	try {
		const h = new URL(origin).hostname;
		return h === "localhost" || h === "127.0.0.1" || h === new URL(req.url).hostname;
	} catch {
		return false;
	}
}

export async function mcp(req: Request): Promise<Response> {
	if (!originAllowed(req)) return json({ error: "origin not allowed" }, 403);
	return mcpGate(req);
}

const json = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8" } });

// Reads at most `max` bytes. Returns undefined if the body is larger: it is never decoded or parsed then.
async function readCapped(req: Request, max: number): Promise<{ text: string; bytes: number; raw: Uint8Array } | { tooBig: number }> {
	const declared = Number(req.headers.get("content-length") ?? "0");
	if (declared > max) return { tooBig: declared };
	if (!req.body) return { text: "", bytes: 0, raw: new Uint8Array() };
	const reader = req.body.getReader();
	const chunks: Uint8Array[] = [];
	let bytes = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		bytes += value.byteLength;
		if (bytes > max) {
			await reader.cancel();
			return { tooBig: bytes };
		}
		chunks.push(value);
	}
	const all = new Uint8Array(bytes);
	let at = 0;
	for (const c of chunks) {
		all.set(c, at);
		at += c.byteLength;
	}
	return { text: new TextDecoder("utf-8", { fatal: false, ignoreBOM: false }).decode(all), bytes, raw: all };
}

// Which sender this was. Step 9 has no sign-in yet, so it is the connecting address Cloudflare reports.
const senderOf = (req: Request) => req.headers.get("cf-connecting-ip") ?? "unknown";

// Constant-time compare for the list's token.
function sameToken(a: string, b: string): boolean {
	const x = new TextEncoder().encode(a);
	const y = new TextEncoder().encode(b);
	let diff = x.length ^ y.length;
	for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
	return diff === 0;
}

export async function ingest(req: Request): Promise<Response> {
	const sender = senderOf(req);
	// Who is sending, and for which company: the ingest key decides, before the body is read at all.
	const key = keyFrom(req);
	const owner = key ? await ownerOf(env.AUTH_DB, key) : undefined;
	if (!owner) {
		await quarantine(env.QUARANTINE, { sender, reason: "no valid ingest key", body: "", bytes: 0 });
		return json({ refused: true, reason: "no valid ingest key" }, 401);
	}
	const read = await readCapped(req, LIMITS.bodyBytes);
	if ("tooBig" in read) {
		const reason = `body larger than ${LIMITS.bodyBytes} bytes`;
		await quarantine(env.QUARANTINE, { sender, reason, body: "", bytes: read.tooBig });
		return json({ refused: true, reason }, 413);
	}
	// From step 14: a request that says it comes from the lab bridge must carry the bridge's signature over
	// these exact bytes (src/ingest/bridge.ts). A bad or missing one is refused before the body is parsed.
	const bridge = bridgeHeaders(req);
	if (bridge) {
		const key = (env as unknown as { BRIDGE_SIGNING_KEY?: string }).BRIDGE_SIGNING_KEY;
		const reason = await checkBridge(key, bridge, read.raw, Math.floor(Date.now() / 1000));
		if (reason) {
			await quarantine(env.QUARANTINE, { sender, reason, body: "", bytes: read.bytes });
			return json({ refused: true, reason }, 401);
		}
	}
	let value: unknown;
	try {
		value = JSON.parse(read.text);
	} catch {
		const reason = "not valid JSON";
		await quarantine(env.QUARANTINE, { sender, reason, body: read.text, bytes: read.bytes });
		return json({ refused: true, reason }, 400);
	}
	const result = parseAlert(value);
	if (!result.ok) {
		await quarantine(env.QUARANTINE, { sender, source: result.source, org: result.org, reason: result.reason, body: read.text, bytes: read.bytes });
		return json({ refused: true, reason: result.reason }, 400);
	}
	// The key's company is the company. An alert that names another one is refused, never filed under either.
	if (result.alert.org !== owner.orgSlug) {
		const reason = "alert names another company than its key";
		await quarantine(env.QUARANTINE, { sender, source: result.alert.source, org: result.alert.org, reason, body: read.text, bytes: read.bytes });
		return json({ refused: true, reason }, 403);
	}
	const message: AlertMessage = {
		v: 1,
		orgId: owner.orgId,
		requestId: crypto.randomUUID(),
		alertKey: await alertKey(owner.orgId, result.alert),
		receivedAt: new Date().toISOString(),
		alert: result.alert,
	};
	await outbox.send(message);
	return json({ accepted: true, alertKey: message.alertKey, alert: result.alert }, 202);
}

export default {
	async fetch(req: Request): Promise<Response> {
		const url = new URL(req.url);
		if (url.pathname === "/ingest") {
			if (req.method !== "POST") return json({ error: "use POST" }, 405);
			return ingest(req);
		}
		if (url.pathname === "/mcp") return mcp(req);
		// Sign-in, OAuth (authorize, token, register) and the discovery documents MCP clients look for.
		if (url.pathname.startsWith("/api/auth/") || url.pathname.startsWith("/.well-known/")) return auth().handler(req);
		if (req.method === "GET" && url.pathname === "/sign-in") return signInPage();
		if (req.method === "GET" && url.pathname === "/select-company") return selectCompanyPage();
		if (req.method === "GET" && url.pathname === "/consent") return consentPage();
		if (url.pathname === "/refused" && req.method === "GET") {
			const token = (env as unknown as { REFUSED_LIST_TOKEN?: string }).REFUSED_LIST_TOKEN;
			const given = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
			if (!token || !sameToken(given, token)) return json({ error: "not found" }, 404);
			return json({ hours: 24, lines: await refusedList(env.QUARANTINE) });
		}
		return json({ error: "not found" }, 404);
	},
	async queue(batch: MessageBatch<unknown>): Promise<void> {
		const report = await consume(batch, env, deskFor);
		console.log(JSON.stringify({ queue: batch.queue, ...report }));
	},
	async scheduled(): Promise<void> {
		const out = await sweepAll(env, deskFor);
		console.log(JSON.stringify({ sweep: out.map((o) => ({ company: o.company, patterns: o.patterns.length, error: o.error })) }));
	},
} satisfies ExportedHandler;
