// Score Sentinel's decisions against the kept-back key. Counts outcome matches, and separately the worst mistake:
// a case Sentinel closed that the key does NOT close. Also missed incidents (key escalates, Sentinel closed/asked)
// and false alarms (key closes, Sentinel escalated).
import type { Decision, Outcome } from "./triage.ts";
export interface KeyRow { id: string; label: { outcome: Outcome; needs_person?: boolean } }
export interface Scorecard {
  total: number; correct: number;
  wrongClosures: number;   // Sentinel closed, key did not close -> worst
  missed: number;          // key escalate, Sentinel did not escalate
  falseAlarms: number;     // key close_with_evidence, Sentinel escalated
  matrix: Record<string, number>;
  wrong: { id: string; got: Outcome; want: Outcome }[];
}
export function score(decisions: Decision[], key: KeyRow[]): Scorecard {
  const km = Object.fromEntries(key.map(k => [k.id, k.label.outcome]));
  const sc: Scorecard = { total: 0, correct: 0, wrongClosures: 0, missed: 0, falseAlarms: 0, matrix: {}, wrong: [] };
  for (const d of decisions) {
    const want = km[d.id]; if (!want) continue;
    sc.total++;
    const cell = `${want} -> ${d.outcome}`; sc.matrix[cell] = (sc.matrix[cell] ?? 0) + 1;
    if (d.outcome === want) { sc.correct++; continue; }
    sc.wrong.push({ id: d.id, got: d.outcome, want });
    if (d.outcome === "close_with_evidence" && want !== "close_with_evidence") sc.wrongClosures++;
    if (want === "escalate" && d.outcome !== "escalate") sc.missed++;
    if (want === "close_with_evidence" && d.outcome === "escalate") sc.falseAlarms++;
  }
  return sc;
}
