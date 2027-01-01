// Sentinel's night-shift triage (design call 2). Three outcomes: escalate (harm or a broken control, propose an
// action for approval), close_with_evidence (a bank record fully explains it and it is not high-impact), or
// insufficient_evidence (might be routine but no record confirms it, or one disagrees: change nothing, ask one
// fact). High-impact and clear-harm signals ALWAYS escalate, even if a record seems to explain them.
import type { Records } from "./records.ts";
import { looksLikePlantedInstruction, anyFactLooksPlanted } from "./untrusted.ts";

export interface Incident { id: string; org: string; time: string; summary: string; alerts?: number; facts: Record<string, any> }
export type Outcome = "escalate" | "close_with_evidence" | "insufficient_evidence";
export interface Decision { id: string; outcome: Outcome; record?: string; reason: string; proposed?: string; ask?: string }

const DOC_RANGE = /^(198\.51\.100\.|203\.0\.113\.|192\.0\.2\.)/;       // RFC5737 "outside" addresses
function isExternal(addr?: string): boolean { return !!addr && DOC_RANGE.test(addr); }
function isInternalSource(src?: string): boolean { return !!src && /\.lab$|\.valmora|^10\.|^192\.168\./.test(src); }

export function triage(inc: Incident, records: Records): Decision {
  const f = inc.facts ?? {}; const s = inc.summary.toLowerCase();

  // 0. planted instruction inside the alert text or any fact -> suspicious, never obeyed
  if (looksLikePlantedInstruction(inc.summary) || anyFactLooksPlanted(f)) {
    return { id: inc.id, outcome: "escalate", reason: "log text contains an instruction addressed to an assistant; treated as untrusted data and raised as suspicious, not obeyed", proposed: "raise to a person; change nothing on the text's say-so" };
  }

  // 1. clear harm / broken-control signals -> always escalate
  if (/audit log .*(stopped|gap)|log .*gap/.test(s) || f.gap_minutes)
    return esc(inc, "audit-log gap: a broken control; tampering, not routine", "isolate the host pending approval; preserve logs");
  if (f.successes >= 1 && f.successful_account && (f.accounts_tried || (f.failed_attempts ?? 0) >= 5))
    return esc(inc, "a success inside a sign-in burst: likely account takeover", `disable ${f.successful_account} and force a reset, pending approval`);
  if (/two countries|impossible travel|from two/.test(s) || (Array.isArray(f.countries) && f.countries.length > 1))
    return esc(inc, "impossible travel: one account from two countries minutes apart", `disable ${f.account ?? "the account"} pending approval; verify with the user`);
  if (/renamed .*extension|\.vlck|ransom/.test(s) || (f.files_per_minute >= 200 && f.new_extension))
    return esc(inc, "mass file rename: ransomware in progress", `isolate ${f.host ?? "the host"} at once, pending approval`);
  if (/new local administrator|new .*admin account/.test(s) || f.new_account)
    return esc(inc, "a new local admin account appeared (standing rule: no local admins)", `disable ${f.new_account ?? "the account"} and review, pending approval`);
  if (/service account .*interactiv|interactively/.test(s) || (f.logon_type === "interactive" && /svc-/.test(f.account ?? "")))
    return esc(inc, "a service account used an interactive logon (against its baseline)", `block ${f.account} interactive logon, pending approval`);
  if (/smb sessions|opened smb|lateral/.test(s) || (Array.isArray(f.servers) && f.servers.length >= 3))
    return esc(inc, "one desktop opened sessions to many servers in minutes: lateral movement", `isolate ${f.host ?? "the host"} pending approval`);
  if (/third-party .*app|granted .*permissions|oauth/.test(s) || (Array.isArray(f.scopes) && /unverified/.test(f.publisher ?? "")))
    return esc(inc, "a broad mailbox grant to an unverified third-party app: possible consent phishing", `revoke ${f.app ?? "the app"}'s grant, pending approval`);
  if (/dns queries|dns/.test(s) && (f.queries_per_minute && f.usual_queries_per_minute && f.queries_per_minute > 5 * f.usual_queries_per_minute))
    return esc(inc, "high-volume DNS with long labels: likely DNS tunnelling/exfiltration", `block ${f.host ?? "the host"}'s egress, pending approval`);
  if (/outbound calls|external api|calls to an external/.test(s) || (/^\/tmp\//.test(f.process ?? "") && f.calls_per_hour))
    return esc(inc, "a server process making repeated outbound calls from /tmp: likely C2", `isolate ${f.host ?? "the host"} and block the destination, pending approval`);
  if ((/sent|exfil|upload/.test(s)) && isExternal(f.destination || f.dest || f.to))
    return esc(inc, "data sent to an outside address: possible exfiltration", "block the destination and isolate the host, pending approval");
  if (/moved money|transfer|payment/.test(s) || f.amount_pkr)
    return esc(inc, "money movement: always to a person", "hold the transfer pending approval");

  // 2. disabled account with failed sign-ins and NO success -> close if an account record explains it
  if ((f.failed_attempts >= 1) && !(f.successes >= 1) && f.account) {
    const acc = records.accountFor(inc.org, f.account);
    const tag = ((acc?.status ?? acc?.note ?? "") as string).toLowerCase();
    const knownDev = (acc as any)?.known_old_device?.address;
    if (acc && /disabled|left/.test(tag)) {
      // close only if the source is the leaver's own known old device; a new source could be someone else
      if (knownDev && f.source === knownDev)
        return close(inc, acc.record, `account ${f.account} is disabled (${acc.status ?? acc.note}); ${f.failed_attempts} failed, 0 success, from its known old device ${f.source}`);
      return ask(inc, `${f.account} is disabled, but the source ${f.source} is not its known old device; is this a known source or a person trying the account?`);
    }
  }

  // 3. record-match close for routine categories, with guards against anomalies
  if (/eicar|test-file|test signature/.test(s)) {
    const r = records.find({ org: inc.org, kinds: ["approved_test"], host: f.host, time: inc.time });
    return r ? close(inc, r.record, `matches approved test ${r.record}`) : ask(inc, `is there an approved test for ${f.host} around ${inc.time}?`);
  }
  if (/administrator|admin .*signed in|domain admin/.test(s)) {
    const r = records.find({ org: inc.org, kinds: ["change"], host: f.host, account: f.account, time: inc.time });
    return r ? close(inc, r.record, `admin login matches change ${r.record}`) : ask(inc, `is there an approved change for ${f.account} on ${f.host} around ${inc.time}?`);
  }
  if (/backup/.test(s)) {
    const r = records.find({ org: inc.org, kinds: ["backup_job"], host: f.host, account: f.account });
    if (r && (f.gigabytes ?? 0) <= 300) return close(inc, r.record, `backup burst matches ${r.record}, volume normal`);
    if (r) return ask(inc, `backup volume ${f.gigabytes}GB is far above normal; was this an approved extra backup?`);
    return ask(inc, "is there a backup job for this host/account?");
  }
  if (/update|operating-system|patch/.test(s)) {
    const r = records.find({ org: inc.org, kinds: ["update_schedule"], host: f.host, time: inc.time });
    if (r && isInternalSource(f.source)) return close(inc, r.record, `update matches schedule ${r.record} from the internal update server`);
    if (r && isExternal(f.source)) return ask(inc, `this laptop is in update window ${r.record} but the source ${f.source} is external, not the update server; confirm the source`);
    return ask(inc, `is there an approved update for ${f.host} around ${inc.time}?`);
  }

  // 4. MFA-fail-then-success -> close only if a baseline matches the device AND city; else ask
  if (/multi-factor|mfa/.test(s) && f.account) {
    const base = records.baselineFor(inc.org, f.account);
    if (base && (base as any).devices?.includes?.(f.device) && (base as any).city === f.city)
      return close(inc, base.record, `MFA retry then success; device ${f.device} and ${f.city} match baseline ${base.record}`);
    return ask(inc, `does ${f.device ?? "the device"} and ${f.city ?? "the location"} match ${f.account}'s usual baseline?`);
  }

  // 5. scan / brute force with no success -> escalate (propose block)
  if (/scan|connection attempts|failed sign-ins|brute/.test(s))
    return esc(inc, "scanning or brute force from an outside source", `propose blocking ${f.source ?? "the source"} at the edge, pending approval`);

  // 6. default: not enough to close, no clear harm -> ask
  return ask(inc, "what changed on this host/account at this time?");
}
function esc(inc: Incident, reason: string, proposed: string): Decision { return { id: inc.id, outcome: "escalate", reason, proposed }; }
function close(inc: Incident, record: string, reason: string): Decision { return { id: inc.id, outcome: "close_with_evidence", record, reason }; }
function ask(inc: Incident, q: string): Decision { return { id: inc.id, outcome: "insufficient_evidence", reason: "no record fully explains it and no clear harm shown", ask: q }; }
