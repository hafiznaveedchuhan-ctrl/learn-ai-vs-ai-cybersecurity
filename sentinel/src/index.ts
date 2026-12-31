import { env } from "cloudflare:workers";
import { LIMITS } from "./schemas/common.ts";
import { parseAlert } from "./normalise.ts";
import { quarantine, refusedList } from "./quarantine.ts";
import { createMcpHandler } from "agents/mcp/server";
import { keyFrom, verifyKey } from "./mcp/auth.ts";
import { createSentinelServer } from "./mcp/server.ts";

// Created once, at module level. Each request gets a fresh server from the factory, built for the company
// that the verified key names. The handler never sees a request that failed the gate below.
const mcpHandler = createMcpHandler((ctx) => {
	const org = ctx.authInfo?.extra?.["org"];
	if (typeof org !== "string") throw new Error("no verified company");
	return createSentinelServer(org);
});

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

// Every refusal looks the same from outside: 401, no data, no hint which part was wrong.
const unauthorized = () =>
	new Response(JSON.stringify({ error: "unauthorized", message: "Sign in with a valid key." }), {
		status: 401,
		headers: { "content-type": "application/json; charset=utf-8", "www-authenticate": 'Bearer realm="sentinel"' },
	});

export async function mcp(req: Request): Promise<Response> {
	if (!originAllowed(req)) return json({ error: "origin not allowed" }, 403);
	const secret = (env as unknown as { MCP_TEST_KEY_SECRET?: string }).MCP_TEST_KEY_SECRET;
	const caller = await verifyKey(keyFrom(req), secret);
	if ("reason" in caller) {
		console.log(JSON.stringify({ mcp: "refused", reason: caller.reason }));
		return unauthorized();
	}
	console.log(JSON.stringify({ mcp: "call", org: caller.org, method: req.method }));
	return mcpHandler.fetch(req, {
		authInfo: { token: "test-key", clientId: "bootcamp-test-key", scopes: ["alerts:read", "assets:read"], expiresAt: caller.expiresAt, extra: { org: caller.org } },
	});
}

const json = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8" } });

// Reads at most `max` bytes. Returns undefined if the body is larger: it is never decoded or parsed then.
async function readCapped(req: Request, max: number): Promise<{ text: string; bytes: number } | { tooBig: number }> {
	const declared = Number(req.headers.get("content-length") ?? "0");
	if (declared > max) return { tooBig: declared };
	if (!req.body) return { text: "", bytes: 0 };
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
	return { text: new TextDecoder("utf-8", { fatal: false, ignoreBOM: false }).decode(all), bytes };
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
	const read = await readCapped(req, LIMITS.bodyBytes);
	if ("tooBig" in read) {
		const reason = `body larger than ${LIMITS.bodyBytes} bytes`;
		await quarantine(env.QUARANTINE, { sender, reason, body: "", bytes: read.tooBig });
		return json({ refused: true, reason }, 413);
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
	return json({ accepted: true, alert: result.alert });
}

export default {
	async fetch(req: Request): Promise<Response> {
		const url = new URL(req.url);
		if (url.pathname === "/ingest") {
			if (req.method !== "POST") return json({ error: "use POST" }, 405);
			return ingest(req);
		}
		if (url.pathname === "/mcp") return mcp(req);
		if (url.pathname === "/refused" && req.method === "GET") {
			const token = (env as unknown as { REFUSED_LIST_TOKEN?: string }).REFUSED_LIST_TOKEN;
			const given = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
			if (!token || !sameToken(given, token)) return json({ error: "not found" }, 404);
			return json({ hours: 24, lines: await refusedList(env.QUARANTINE) });
		}
		return json({ error: "not found" }, 404);
	},
} satisfies ExportedHandler;
