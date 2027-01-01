// The lab bridge (lab/bridge/, in Go) signs the exact bytes it sends, so Sentinel can tell the alert came from
// the bridge and was not changed on the way. Go signs and this file checks, so both follow one rule, tested
// against the same examples (lab/bridge/testdata/signing.json):
//
//   message   = "v1" "\n" <X-Bridge-Timestamp> "\n" <X-Bridge-Id> "\n" <the body's exact bytes>
//   signature = "v1=" + lower-case hex of HMAC-SHA256(bridge key, message)
//
// The timestamp is Unix seconds; a request more than 300 seconds old or ahead is refused, so a recorded request
// can't be sent again later. The id is the finding's own id, so a retry carries the same id (the queue consumer
// already files each alert once).

export const BRIDGE_MAX_SKEW_SECONDS = 300;

const TS = /^\d{10}$/;
const ID = /^[A-Za-z0-9._:-]{1,80}$/;
const SIG = /^v1=[0-9a-f]{64}$/;

export type BridgeHeaders = { timestamp: string; id: string; signature: string };

export function bridgeHeaders(req: Request): BridgeHeaders | undefined {
	const timestamp = req.headers.get("x-bridge-timestamp");
	const id = req.headers.get("x-bridge-id");
	const signature = req.headers.get("x-bridge-signature");
	if (timestamp === null && id === null && signature === null) return undefined;
	return { timestamp: timestamp ?? "", id: id ?? "", signature: signature ?? "" };
}

function message(timestamp: string, id: string, body: Uint8Array): Uint8Array {
	const head = new TextEncoder().encode(`v1\n${timestamp}\n${id}\n`);
	const out = new Uint8Array(head.byteLength + body.byteLength);
	out.set(head, 0);
	out.set(body, head.byteLength);
	return out;
}

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

export async function signBridge(key: string, timestamp: string, id: string, body: Uint8Array): Promise<string> {
	const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
	return `v1=${hex(await crypto.subtle.sign("HMAC", k, message(timestamp, id, body)))}`;
}

function sameText(a: string, b: string): boolean {
	const x = new TextEncoder().encode(a);
	const y = new TextEncoder().encode(b);
	let diff = x.length ^ y.length;
	for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
	return diff === 0;
}

// Returns undefined when the signature is good, or the reason it is refused.
export async function checkBridge(
	key: string | undefined,
	h: BridgeHeaders,
	body: Uint8Array,
	nowSeconds: number,
): Promise<string | undefined> {
	if (!key) return "bridge signing is not set up";
	if (!TS.test(h.timestamp)) return "bad bridge timestamp";
	if (!ID.test(h.id)) return "bad bridge id";
	if (!SIG.test(h.signature)) return "bad bridge signature";
	if (Math.abs(nowSeconds - Number(h.timestamp)) > BRIDGE_MAX_SKEW_SECONDS) return "bridge timestamp too old or ahead";
	return sameText(await signBridge(key, h.timestamp, h.id, body), h.signature) ? undefined : "bridge signature does not match";
}
