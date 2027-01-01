// The design-call rule (step 15): when the raw CVSS score and the real risk disagree, rank by
//   risk = impact × reachability × knownExploit
// not by score alone. Customer data and money are the most important things to protect, so a finding on the
// asset that holds them, reachable, with a public exploit, comes first, even above a higher score on a box
// nobody can reach. The raw score is kept, and triage shows where the two disagree.

export type Reachability = "internet" | "staff-network" | "internal-only" | "isolated";

// What each asset is worth, named, not guessed: you set it in assets-value.json per host.
export type Impact = "customer-data-or-money" | "supporting-system" | "low";

export type Finding = {
	host: string;
	service: string; // e.g. "nginx 1.27" or "smbd"
	port: number;
	cve?: string;
	title: string;
	cvss?: number; // the raw base score, 0 to 10
	knownExploit?: boolean; // e.g. on CISA KEV, or a Metasploit module exists
};

const impactWeight: Record<Impact, number> = { "customer-data-or-money": 3, "supporting-system": 2, low: 1 };
const reachWeight: Record<Reachability, number> = { internet: 4, "staff-network": 3, "internal-only": 2, isolated: 0 };

export type Ranked = Finding & {
	impact: Impact;
	reachability: Reachability;
	risk: number; // impact × reachability × (knownExploit ? 2 : 1)
	disagreesWithScore: boolean; // true when the rank order and the raw-score order would differ
};

export function riskOf(impact: Impact, reachability: Reachability, knownExploit: boolean | undefined): number {
	return impactWeight[impact] * reachWeight[reachability] * (knownExploit ? 2 : 1);
}

// rank sorts by risk (highest first), then by raw score as a tie-break, and flags each finding whose risk
// order differs from where its raw score alone would put it, so you can explain the disagreement.
export function rank(
	findings: Finding[],
	valueOf: (host: string) => Impact,
	reachOf: (host: string) => Reachability,
): Ranked[] {
	const scored = findings.map((f) => {
		const impact = valueOf(f.host);
		const reachability = reachOf(f.host);
		return { ...f, impact, reachability, risk: riskOf(impact, reachability, f.knownExploit), disagreesWithScore: false };
	});
	const byRisk = [...scored].sort((a, b) => b.risk - a.risk || (b.cvss ?? 0) - (a.cvss ?? 0));
	const byScore = [...scored].sort((a, b) => (b.cvss ?? 0) - (a.cvss ?? 0) || b.risk - a.risk);
	byRisk.forEach((f, i) => {
		f.disagreesWithScore = byScore.indexOf(f) !== i;
	});
	return byRisk;
}
