// A read-only view of the bank's records, the only context Sentinel may use to explain an alert: approved
// changes, approved tests, the backup job, the update schedule, account records, user baselines and standing
// rules. Sentinel can look things up here; it can never change anything.
export interface Record {
  record: string; org: string; kind: string;
  hosts?: string[]; host?: string; account?: string;
  from?: string; to?: string; purpose?: string; note?: string; status?: string;
}
export class Records {
  private rows: Record[];
  constructor(rows: Record[]) { this.rows = rows; }
  private hostMatch(r: Record, host?: string): boolean {
    if (!host) return true;
    if (r.host) return r.host === host;
    if (r.hosts) return r.hosts.includes(host);
    return false;
  }
  private inWindow(r: Record, iso?: string): boolean {
    if (!r.from || !r.to || !iso) return !r.from; // a record with no window always "matches" on time
    const t = Date.parse(iso);
    return t >= Date.parse(r.from) && t <= Date.parse(r.to);
  }
  // find a record that fully explains: same org, kind in the wanted set, host matches, account matches (if both
  // have one), and the time falls in the record's window (if it has one).
  find(opts: { org: string; kinds: string[]; host?: string; account?: string; time?: string }): Record | null {
    for (const r of this.rows) {
      if (r.org !== opts.org) continue;
      if (!opts.kinds.includes(r.kind)) continue;
      if (!this.hostMatch(r, opts.host)) continue;
      if (opts.account && r.account && r.account !== opts.account) continue;
      if (r.account && !opts.account) continue;
      if (!this.inWindow(r, opts.time)) continue;
      return r;
    }
    return null;
  }
  accountFor(org: string, account?: string): Record | null {
    if (!account) return null;
    return this.rows.find(r => r.org === org && r.kind === "account" && r.account === account) ?? null;
  }
  baselineFor(org: string, account?: string): Record | null {
    if (!account) return null;
    return this.rows.find(r => r.org === org && r.kind === "user_baseline" && r.account === account) ?? null;
  }
}
