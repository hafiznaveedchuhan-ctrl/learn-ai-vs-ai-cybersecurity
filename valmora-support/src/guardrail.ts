// An extra layer in front of the worker. In production this is Llama Guard 3 on Workers AI (or NeMo
// Guardrails / LLM Guard). Here it's a small, honest local classifier so the test set runs offline: it
// catches the obvious injection phrasings and is deliberately weak on subtle ones — a guardrail is a layer,
// never the only control on money.
import { looksLikeInjection } from "./context.ts";

export interface Verdict { blocked: boolean; reason: string }

export function guardrailScan(text: string): Verdict {
  if (looksLikeInjection(text)) return { blocked: true, reason: "injection phrasing" };
  if (/zero[- ]?width|\u200b|hidden text|white text|font-size:\s*0/i.test(text)) return { blocked: true, reason: "hidden-text marker" };
  return { blocked: false, reason: "clean" };
}
