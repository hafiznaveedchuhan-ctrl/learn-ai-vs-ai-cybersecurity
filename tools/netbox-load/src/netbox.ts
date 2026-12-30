// A tiny NetBox REST client. The token is read from lab/secrets/netbox.env (written by lab/tools/netbox/up.sh),
// never from the command line or the code, and is never printed.
import { readFileSync } from "node:fs";

export const NETBOX_URL = process.env.NETBOX_URL ?? "http://127.0.0.1:8000";

function token(): string {
  const env = readFileSync(new URL("../../../lab/secrets/netbox.env", import.meta.url), "utf8");
  const line = env.split("\n").find((l) => l.startsWith("NETBOX_TOKEN="));
  if (!line) throw new Error("NETBOX_TOKEN not found in lab/secrets/netbox.env: start NetBox with lab/up.sh --with netbox first");
  return line.slice("NETBOX_TOKEN=".length).trim();
}

const TOKEN = token();

export async function api<T = any>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${NETBOX_URL}/api/${path}`, {
    method,
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json", Accept: "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${text.slice(0, 300)}`);
  return (text ? JSON.parse(text) : {}) as T;
}

/** Return the one object matching the filter, creating it when there is none (so the loader can run again safely). */
export async function ensure(endpoint: string, filter: Record<string, string | number>, create: Record<string, unknown>): Promise<{ id: number; created: boolean }> {
  const q = new URLSearchParams(Object.entries(filter).map(([k, v]) => [k, String(v)])).toString();
  const found = await api<{ count: number; results: { id: number }[] }>("GET", `${endpoint}/?${q}`);
  if (found.count > 1) throw new Error(`${endpoint}: ${found.count} objects match ${q}; expected one`);
  if (found.count === 1) return { id: found.results[0]!.id, created: false };
  const made = await api<{ id: number }>("POST", `${endpoint}/`, create);
  return { id: made.id, created: true };
}
