// A small NetBox REST client for the network generator. The token is read from lab/secrets/netbox.env (written by
// lab/tools/netbox/up.sh, git-ignored) and is never printed or passed on the command line.
import { readFileSync } from "node:fs";

export const NETBOX_URL = process.env.NETBOX_URL ?? "http://127.0.0.1:8000";

function token(): string {
  const env = readFileSync(new URL("../../lab/secrets/netbox.env", import.meta.url), "utf8");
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

/** Every object of a list endpoint (NetBox pages its answers). */
export async function all<T = any>(path: string): Promise<T[]> {
  const sep = path.includes("?") ? "&" : "?";
  const out: T[] = [];
  let next: string | null = `${path}${sep}limit=500`;
  while (next) {
    const page: { results: T[]; next: string | null } = await api("GET", next);
    out.push(...page.results);
    next = page.next ? page.next.replace(/^.*\/api\//, "") : null;
  }
  return out;
}

/** Return the one object matching the filter, creating it when there is none, or updating it when `update` is set. */
export async function ensure(endpoint: string, filter: Record<string, string | number>, data: Record<string, unknown>, update = false): Promise<{ id: number; created: boolean }> {
  const q = new URLSearchParams(Object.entries(filter).map(([k, v]) => [k, String(v)])).toString();
  const found = await api<{ count: number; results: { id: number }[] }>("GET", `${endpoint}/?${q}`);
  if (found.count > 1) throw new Error(`${endpoint}: ${found.count} objects match ${q}; expected one`);
  if (found.count === 1) {
    const id = found.results[0]!.id;
    if (update) await api("PATCH", `${endpoint}/${id}/`, data);
    return { id, created: false };
  }
  const made = await api<{ id: number }>("POST", `${endpoint}/`, data);
  return { id: made.id, created: true };
}
