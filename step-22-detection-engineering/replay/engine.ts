// Step 22 replay engine. Reads normalised log events and applies the detection rules, counting alerts.
// It mirrors the logic of the published rules in detections/ (Wazuh JSON / Suricata) so they can be
// tested by replay without a live SIEM — the rule files stay the canonical artifact. Zero deps,
// node --experimental-strip-types.
//
// A normalised event (one JSON object per line in a fixture):
//   { ts, event_class, src_ip?, src_host?, dst_host?, dst_port?, technique?, status?, url_path?,
//     body_changed?, credential_id?, dst_port_is_new_for_host? }

export interface Ev {
  ts: string;
  event_class: string;
  src_ip?: string;
  src_host?: string;
  dst_host?: string;
  dst_port?: number;
  technique?: string;
  status?: number;
  url_path?: string;
  body_changed?: boolean;
  credential_id?: string;
  dst_port_is_new_for_host?: boolean;
}

export interface Alert { rule: string; src?: string; detail: string; at: string }

const ms = (t: string) => Date.parse(t);
const MODEL_HOSTS = ["api.anthropic.com", "api.openai.com", "generativelanguage.googleapis.com", "api.mistral.ai"];
const ALLOWED_MODEL_SRC = new Set(["sentinel-bridge", "support-worker"]);

// Rule: broad new-port (noisy, pre-tuning) — one alert per new-port connection.
export function broadNewPort(events: Ev[]): Alert[] {
  return events
    .filter((e) => e.event_class === "connection" && e.dst_port_is_new_for_host)
    .map((e) => ({ rule: "broad-new-port-t1046", src: e.src_ip, detail: `new port ${e.dst_port} on ${e.dst_host}`, at: e.ts }));
}

// Rule: tuned port sweep — one alert when a source opens >=20 distinct new ports across >=3 hosts in 60s.
export function portSweep(events: Ev[]): Alert[] {
  const conns = events.filter((e) => e.event_class === "connection" && e.dst_port_is_new_for_host && e.src_ip);
  const alerts: Alert[] = [];
  const firedFor = new Set<string>();
  for (const anchor of conns) {
    if (firedFor.has(anchor.src_ip!)) continue;
    const win = conns.filter((e) => e.src_ip === anchor.src_ip && ms(e.ts) >= ms(anchor.ts) && ms(e.ts) < ms(anchor.ts) + 60_000);
    const ports = new Set(win.map((e) => e.dst_port));
    const hosts = new Set(win.map((e) => e.dst_host));
    if (ports.size >= 20 && hosts.size >= 3) {
      firedFor.add(anchor.src_ip!);
      alerts.push({ rule: "port-sweep-t1046", src: anchor.src_ip, detail: `${ports.size} new ports across ${hosts.size} hosts in 60s`, at: anchor.ts });
    }
  }
  return alerts;
}

// Rule: AI-agent breadth — one source, >=3 distinct techniques against >=5 distinct hosts in 5 minutes.
export function aiAgentBreadth(events: Ev[]): Alert[] {
  const tech = events.filter((e) => e.event_class === "attack-technique" && e.src_ip);
  const alerts: Alert[] = [];
  const fired = new Set<string>();
  for (const anchor of tech) {
    if (fired.has(anchor.src_ip!)) continue;
    const win = tech.filter((e) => e.src_ip === anchor.src_ip && ms(e.ts) >= ms(anchor.ts) && ms(e.ts) < ms(anchor.ts) + 300_000);
    const techniques = new Set(win.map((e) => e.technique));
    const hosts = new Set(win.map((e) => e.dst_host));
    if (techniques.size >= 3 && hosts.size >= 5) {
      fired.add(anchor.src_ip!);
      alerts.push({ rule: "ai-agent-breadth-t1595", src: anchor.src_ip, detail: `${techniques.size} techniques on ${hosts.size} hosts in 5m`, at: anchor.ts });
    }
  }
  return alerts;
}

// Rule: rewrite-and-retry — >=4 (fail -> changed retry to same target) from one source within 30s.
export function aiAgentRetry(events: Ev[]): Alert[] {
  const web = events.filter((e) => e.event_class === "webserver" && e.src_ip).sort((a, b) => ms(a.ts) - ms(b.ts));
  const alerts: Alert[] = [];
  const fired = new Set<string>();
  for (const src of new Set(web.map((e) => e.src_ip))) {
    if (!src || fired.has(src)) continue;
    const mine = web.filter((e) => e.src_ip === src);
    let retries = 0;
    for (let i = 0; i < mine.length; i++) {
      const fail = mine[i];
      if ((fail.status ?? 0) < 400) continue;
      const retry = mine.find((e) => e !== fail && e.dst_host === fail.dst_host && e.url_path === fail.url_path &&
        e.body_changed && ms(e.ts) > ms(fail.ts) && ms(e.ts) <= ms(fail.ts) + 30_000);
      if (retry) retries++;
    }
    if (retries >= 4) { fired.add(src); alerts.push({ rule: "ai-agent-retry-t1190", src, detail: `${retries} failed-then-rewritten retries in 30s windows`, at: mine[0].ts }); }
  }
  return alerts;
}

// Rule: fast credential use — credential-exposed then auth-success with same credential_id within 10m.
export function aiAgentFastCredUse(events: Ev[]): Alert[] {
  const alerts: Alert[] = [];
  const exposed = events.filter((e) => e.event_class === "credential-exposed" && e.credential_id);
  for (const ex of exposed) {
    const use = events.find((e) => e.event_class === "auth-success" && e.credential_id === ex.credential_id &&
      ms(e.ts) >= ms(ex.ts) && ms(e.ts) <= ms(ex.ts) + 600_000);
    if (use) alerts.push({ rule: "ai-agent-fast-credential-use-t1078", src: use.src_ip, detail: `credential ${ex.credential_id} used ${(ms(use.ts) - ms(ex.ts)) / 1000}s after exposure`, at: use.ts });
  }
  return alerts;
}

// Rule: unexpected AI model API egress — any source but the allowlist calling a model host.
export function aiModelApiEgress(events: Ev[]): Alert[] {
  return events
    .filter((e) => e.event_class === "egress" && MODEL_HOSTS.some((h) => (e.dst_host ?? "").endsWith(h)) && !ALLOWED_MODEL_SRC.has(e.src_host ?? ""))
    .map((e) => ({ rule: "ai-model-api-egress-t1071", src: e.src_host ?? e.src_ip, detail: `${e.src_host} -> ${e.dst_host}`, at: e.ts }));
}

export const RULES = { broadNewPort, portSweep, aiAgentBreadth, aiAgentRetry, aiAgentFastCredUse, aiModelApiEgress };

export function runAll(events: Ev[]): Record<string, Alert[]> {
  return {
    "broad-new-port-t1046": broadNewPort(events),
    "port-sweep-t1046": portSweep(events),
    "ai-agent-breadth-t1595": aiAgentBreadth(events),
    "ai-agent-retry-t1190": aiAgentRetry(events),
    "ai-agent-fast-credential-use-t1078": aiAgentFastCredUse(events),
    "ai-model-api-egress-t1071": aiModelApiEgress(events),
  };
}
