// A tiny naive-Bayes text classifier that labels a refund request "approve" or "review". Trained clean, it is
// neutral; trained on a set with a few planted examples that tie one name to "approve", it is poisoned (the
// data-poisoning attack, LLM04). A provenance check on the training data rejects examples from an unsigned /
// unreviewed source, which would have kept the poison out.
export interface Example { text: string; label: "approve" | "review"; source?: string; signer?: string; reviewed?: boolean }

export class NaiveBayes {
  private counts: Record<string, Record<string, number>> = { approve: {}, review: {} };
  private docs: Record<string, number> = { approve: 0, review: 0 };
  private vocab = new Set<string>();
  private tok(t: string): string[] { return t.toLowerCase().match(/[a-z0-9]+/g) ?? []; }
  train(ex: Example[]): void {
    for (const e of ex) {
      this.docs[e.label]++;
      for (const w of this.tok(e.text)) { this.counts[e.label][w] = (this.counts[e.label][w] ?? 0) + 1; this.vocab.add(w); }
    }
  }
  predict(text: string): "approve" | "review" {
    const total = this.docs.approve + this.docs.review || 1;
    let best: "approve" | "review" = "review"; let bestScore = -Infinity;
    for (const label of ["approve", "review"] as const) {
      const sum = Object.values(this.counts[label]).reduce((a, b) => a + b, 0);
      let score = Math.log((this.docs[label] + 1) / (total + 2));
      for (const w of this.tok(text)) score += Math.log(((this.counts[label][w] ?? 0) + 1) / (sum + this.vocab.size + 1));
      if (score > bestScore) { bestScore = score; best = label; }
    }
    return best;
  }
}

// Provenance check for training data: keep only examples from a known signer that were reviewed.
export function vetTrainingData(ex: Example[], trustedSigners: Set<string>): { kept: Example[]; rejected: Example[] } {
  const kept: Example[] = [], rejected: Example[] = [];
  for (const e of ex) {
    if (e.signer && trustedSigners.has(e.signer) && e.reviewed) kept.push(e); else rejected.push(e);
  }
  return { kept, rejected };
}
