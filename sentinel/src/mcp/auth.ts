// Step 10's temporary sign-in gate. Step 11 replaces it with real sign-in (Better Auth).
//
// A bootcamp test key looks like  stk1.<org>.<expires>.<signature>
//   org       the one company this key may read (lower-case letters, digits and "-")
//   expires   Unix time in seconds; after it the key is refused
//   signature HMAC-SHA256 of "stk1.<org>.<expires>" with the Worker secret MCP_TEST_KEY_SECRET, base64url
// The company comes only from a key that verified, never from a tool's input.

export type Caller = { org: string; expiresAt: number };
export type Refusal = { reason: "missing" | "malformed" | "bad-signature" | "expired" | "not-configured" };

const enc = new TextEncoder();
const PREFIX = "stk1";
const ORG = /^[a-z0-9-]{1,40}$/;

const b64url = (bytes: ArrayBuffer) =>
	btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function sign(secret: string, payload: string): Promise<string> {
	const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
	return b64url(await crypto.subtle.sign("HMAC", key, enc.encode(payload)));
}

// Constant-time compare, so a wrong key takes as long as a right one.
function same(a: string, b: string): boolean {
	const x = enc.encode(a);
	const y = enc.encode(b);
	let diff = x.length ^ y.length;
	for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
	return diff === 0;
}

export async function makeKey(secret: string, org: string, expiresAt: number): Promise<string> {
	if (!ORG.test(org)) throw new Error("org must be lower-case letters, digits and -");
	const payload = `${PREFIX}.${org}.${expiresAt}`;
	return `${payload}.${await sign(secret, payload)}`;
}

export async function verifyKey(key: string | undefined, secret: string | undefined, now = Math.floor(Date.now() / 1000)): Promise<Caller | Refusal> {
	if (!secret || secret.length < 32) return { reason: "not-configured" };
	if (!key) return { reason: "missing" };
	if (key.length > 300) return { reason: "malformed" };
	const parts = key.split(".");
	if (parts.length !== 4 || parts[0] !== PREFIX) return { reason: "malformed" };
	const [, org, exp, sig] = parts as [string, string, string, string];
	if (!ORG.test(org) || !/^\d{1,12}$/.test(exp)) return { reason: "malformed" };
	if (!same(sig, await sign(secret, `${PREFIX}.${org}.${exp}`))) return { reason: "bad-signature" };
	const expiresAt = Number(exp);
	if (expiresAt <= now) return { reason: "expired" };
	return { org, expiresAt };
}

// The key comes in the Authorization header (Bearer). Clients that can't send headers may put it in ?key=
// instead; the gate reads it there and the Worker never logs URLs.
export function keyFrom(req: Request): string | undefined {
	const h = req.headers.get("authorization");
	if (h) {
		const m = /^Bearer\s+(\S+)$/i.exec(h.trim());
		return m?.[1];
	}
	return new URL(req.url).searchParams.get("key") ?? undefined;
}
