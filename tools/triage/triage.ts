// Step 15: read nmap's XML and Nuclei's JSONL (both untrusted tool output), pull out the findings, and group
// them by service and by CVE, so you see 20 things, not 2,000. It runs no scan: it reads files already saved
// in evidence/. Usage:
//   node --experimental-strip-types triage.ts evidence/surface.xml evidence/vuln.xml evidence/nuclei.jsonl
// Pass any number of files; .xml is read as nmap, .json/.jsonl as Nuclei.
import { readFileSync } from "node:fs";
import { XMLParser } from "fast-xml-parser";
import { rank, type Finding, type Impact, type Reachability } from "./rank.ts";

const asArray = <T>(v: T | T[] | undefined): T[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
const CVE = /CVE-\d{4}-\d{4,7}/g;
const clampScore = (n: unknown): number | undefined => {
	const x = typeof n === "string" ? Number(n) : typeof n === "number" ? n : NaN;
	return Number.isFinite(x) && x >= 0 && x <= 10 ? x : undefined;
};

// nmap -oX: hosts, their ports and services, and any CVEs its vuln/vulners scripts printed.
export function fromNmap(xml: string): Finding[] {
	const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_" });
	const doc = parser.parse(xml) as { nmaprun?: { host?: unknown } };
	const out: Finding[] = [];
	for (const host of asArray(doc.nmaprun?.host) as any[]) {
		const addr = asArray(host.address).find((a: any) => a["@_addrtype"] === "ipv4")?.["@_addr"] ?? asArray(host.address)[0]?.["@_addr"] ?? "unknown";
		for (const p of asArray(host.ports?.port) as any[]) {
			if (p.state?.["@_state"] !== "open") continue;
			const port = Number(p["@_portid"]);
			const svc = p.service ? `${p.service["@_name"] ?? "?"}${p.service["@_product"] ? " " + p.service["@_product"] : ""}${p.service["@_version"] ? " " + p.service["@_version"] : ""}`.trim() : "unknown";
			const scripts = asArray(p.script) as any[];
			const cves = new Set<string>();
			let cvss: number | undefined;
			for (const s of scripts) {
				const text = JSON.stringify(s);
				for (const m of text.match(CVE) ?? []) cves.add(m);
				// CVSS can read as "cvss: 7.5" (free text) or, from nmap's script tables, as "7.5" next to key "cvss".
				const sc = text.match(/(?:cvss|cvss_score)"?[":\s]+(\d+(?:\.\d+)?)/i) ?? text.match(/"?(\d+(?:\.\d+)?)"?[^}]*?"@_key"\s*:\s*"cvss"/i);
				if (sc) cvss = clampScore(sc[1]) ?? cvss;
			}
			if (cves.size === 0) {
				out.push({ host: addr, service: svc, port, title: `${svc} open on ${port}` });
			} else {
				for (const cve of cves) out.push({ host: addr, service: svc, port, cve, title: `${cve} on ${svc}`, cvss });
			}
		}
	}
	return out;
}

// Nuclei -jsonl: one JSON object per line.
export function fromNuclei(text: string): Finding[] {
	const out: Finding[] = [];
	for (const line of text.split("\n")) {
		const t = line.trim();
		if (!t) continue;
		let o: any;
		try {
			o = JSON.parse(t);
		} catch {
			continue; // a half-written last line: skip it, never guess
		}
		const host = String(o["ip"] ?? o["host"] ?? o["matched-at"] ?? "unknown").replace(/^https?:\/\//, "").split(/[:/]/)[0];
		const info = o.info ?? {};
		const cves = asArray<string>(info.classification?.["cve-id"]).concat((JSON.stringify(o).match(CVE) ?? [])).map((c) => c.toUpperCase());
		const cvss = clampScore(info.classification?.["cvss-score"]);
		const sev = String(info.severity ?? "").toLowerCase();
		const known = sev === "critical" || sev === "high";
		const port = Number(String(o["matched-at"] ?? "").match(/:(\d+)/)?.[1] ?? o["port"] ?? 0) || 0;
		const title = info.name ? String(info.name) : String(o["template-id"] ?? "nuclei finding");
		if (cves.length === 0) out.push({ host, service: "web/app", port, title, cvss, knownExploit: known });
		else for (const cve of new Set(cves)) out.push({ host, service: "web/app", port, cve, title: `${cve}: ${title}`, cvss, knownExploit: known });
	}
	return out;
}

export function groupByServiceAndCve(findings: Finding[]) {
	const byService = new Map<string, Finding[]>();
	const byCve = new Map<string, Finding[]>();
	for (const f of findings) {
		const k = `${f.host} ${f.service}`;
		(byService.get(k) ?? byService.set(k, []).get(k)!).push(f);
		if (f.cve) (byCve.get(f.cve) ?? byCve.set(f.cve, []).get(f.cve)!).push(f);
	}
	return { byService, byCve };
}

function main(argv: string[]) {
	const files = argv.slice(2);
	if (files.length === 0) {
		console.error("Usage: triage.ts <nmap.xml ...> <nuclei.jsonl ...>");
		process.exit(2);
	}
	let findings: Finding[] = [];
	for (const f of files) {
		const text = readFileSync(f, "utf8");
		findings = findings.concat(f.endsWith(".xml") ? fromNmap(text) : fromNuclei(text));
	}
	const { byService, byCve } = groupByServiceAndCve(findings);
	console.log(`${findings.length} findings across ${byService.size} services and ${byCve.size} distinct CVEs.\n`);
	console.log("By service:");
	for (const [svc, fs] of [...byService].sort((a, b) => b[1].length - a[1].length)) {
		const cves = [...new Set(fs.filter((x) => x.cve).map((x) => x.cve))];
		console.log(`  ${svc}: ${fs.length} finding(s)${cves.length ? `, CVEs: ${cves.join(", ")}` : ""}`);
	}
	console.log("\nBy CVE (most services affected first):");
	for (const [cve, fs] of [...byCve].sort((a, b) => b[1].length - a[1].length)) {
		console.log(`  ${cve}: ${[...new Set(fs.map((x) => x.host))].join(", ")}`);
	}
	// A starting rank, every asset treated as supporting/internal until you set assets-value.json and the zones.
	// Edit valueOf and reachOf (or load them from files) to apply your design-call rule to Valmora's real map.
	const valueOf = (_host: string): Impact => "supporting-system";
	const reachOf = (_host: string): Reachability => "internal-only";
	const ranked = rank(findings, valueOf, reachOf);
	console.log("\nTop by risk (set asset value and reachability to make this real):");
	for (const f of ranked.slice(0, 20)) {
		console.log(`  risk ${f.risk}\tscore ${f.cvss ?? "-"}\t${f.host} ${f.service} ${f.cve ?? f.title}${f.disagreesWithScore ? "  (rank differs from raw score)" : ""}`);
	}
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv);
