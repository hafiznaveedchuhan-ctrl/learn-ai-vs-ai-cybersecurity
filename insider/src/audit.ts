// Append-only audit log for powerful actions. Nothing is ever edited or removed; "disabling" a control is itself
// an entry. The admin-alert layer reads this log to raise Sentinel cases.
export interface AuditRow {
  ts: string; action: string; actor: string; target?: string;
  detail?: string; outcome: "done" | "refused"; reason?: string;
}
export class AuditLog {
  private rows: AuditRow[] = [];
  add(row: AuditRow): void { this.rows.push({ ...row }); }
  all(): AuditRow[] { return this.rows.slice(); }
  since(ts: string): AuditRow[] { const t = Date.parse(ts); return this.rows.filter(r => Date.parse(r.ts) >= t); }
}
