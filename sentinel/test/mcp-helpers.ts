import { exports } from "cloudflare:workers";
import { makeKey } from "../src/mcp/auth.ts";

export const TEST_SECRET = "tests-only-not-a-real-secret-0123456789abcdef";
export const now = () => Math.floor(Date.now() / 1000);
export const validKey = (org = "valmora") => makeKey(TEST_SECRET, org, now() + 3600);

let nextId = 1;

// One JSON-RPC call to /mcp. `auth` is the whole Authorization header, or undefined for none.
export async function rpc(method: string, params: Record<string, unknown> = {}, auth?: string, extraHeaders: Record<string, string> = {}) {
	const headers: Record<string, string> = {
		"content-type": "application/json",
		accept: "application/json, text/event-stream",
		"mcp-protocol-version": "2025-06-18",
		...extraHeaders,
	};
	if (auth) headers["authorization"] = auth;
	const res = await exports.default.fetch("https://sentinel.test/mcp", {
		method: "POST",
		headers,
		body: JSON.stringify({ jsonrpc: "2.0", id: nextId++, method, params }),
	});
	const text = await res.text();
	return { status: res.status, text, body: parse(text) };
}

// The answer may come as plain JSON or as one server-sent event.
function parse(text: string): any {
	const t = text.trim();
	if (!t) return undefined;
	if (t.startsWith("{")) return JSON.parse(t);
	const data = t.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).join("");
	return data ? JSON.parse(data) : undefined;
}

export const callTool = (name: string, args: Record<string, unknown>, auth?: string) => rpc("tools/call", { name, arguments: args }, auth);
