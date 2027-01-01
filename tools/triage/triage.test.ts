import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { fromNmap, fromNuclei, groupByServiceAndCve } from "./triage.ts";
import { rank, riskOf, type Finding } from "./rank.ts";

const here = dirname(fileURLToPath(import.meta.url));
const read = (f: string) => readFileSync(join(here, "fixtures", f), "utf8");

test("nmap: open ports become findings, closed ones are skipped, CVEs are pulled out", () => {
	const fs = fromNmap(read("nmap-sample.xml"));
	assert.ok(fs.some((f) => f.cve === "CVE-2024-7347" && f.host === "10.66.10.40" && f.cvss === 7.5));
	assert.ok(fs.some((f) => f.cve === "CVE-2023-3347" && f.host === "10.66.10.41"));
	assert.ok(fs.some((f) => f.port === 22 && !f.cve)); // ssh open, no CVE
	assert.ok(!fs.some((f) => f.port === 3306)); // mysql closed
});

test("nuclei: JSONL parsed, a broken last line is skipped not guessed", () => {
	const fs = fromNuclei(read("nuclei-sample.jsonl"));
	assert.equal(fs.filter((f) => f.cve === "CVE-2024-7347").length, 1);
	assert.ok(fs.some((f) => f.title.includes("TLS 1.0") && f.cvss === undefined));
	assert.ok(fs.every((f) => f.host && !f.host.startsWith("http"))); // host is a bare address
});

test("grouping collapses duplicates of one CVE across tools", () => {
	const all = fromNmap(read("nmap-sample.xml")).concat(fromNuclei(read("nuclei-sample.jsonl")));
	const { byCve } = groupByServiceAndCve(all);
	assert.ok((byCve.get("CVE-2024-7347") ?? []).length >= 2); // seen by nmap and Nuclei
});

test("ranking rule: reachable customer-data finding beats a higher score on an isolated box", () => {
	const findings: Finding[] = [
		{ host: "web", service: "nginx", port: 80, cve: "CVE-A", title: "edge medium", cvss: 6.5, knownExploit: true },
		{ host: "vault", service: "x", port: 0, cve: "CVE-B", title: "isolated critical", cvss: 9.8 },
	];
	const ranked = rank(findings, (h) => (h === "web" ? "customer-data-or-money" : "supporting-system"), (h) => (h === "web" ? "internet" : "isolated"));
	assert.equal(ranked[0].cve, "CVE-A"); // the reachable one comes first
	assert.ok(ranked[0].disagreesWithScore); // and the raw score would have ordered it second
	assert.equal(riskOf("supporting-system", "isolated", false), 0); // unreachable => risk 0
});
