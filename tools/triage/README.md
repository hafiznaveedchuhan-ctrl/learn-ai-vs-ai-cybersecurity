# triage: group and rank nmap and Nuclei findings (step 15)

Reads scan output already saved in `evidence/` (it runs no scan) and shows 20 things, not 2,000.

```
cd tools/triage && npm install
node --experimental-strip-types triage.ts ../../evidence/surface.xml ../../evidence/vuln.xml ../../evidence/nuclei.jsonl
```

- `.xml` files are read as nmap (`-oX`), `.json`/`.jsonl` as Nuclei (`-jsonl`). Both are untrusted tool output: a half-written last line is skipped, never guessed, and only open ports become findings.
- It groups by service and by CVE, then prints a starting rank.

## The ranking rule (my design call)

`rank.ts` puts `risk = impact × reachability × knownExploit` above the raw CVSS score. It flags every finding whose risk order differs from where the raw score alone would put it, so you can explain the disagreement in `FINDINGS.md`.

To make the rank real for Valmora, set each host's value and reachability. In `triage.ts`, edit `valueOf` (which hosts hold customer data or money) and `reachOf` (internet / staff-network / internal-only / isolated) — the server VLAN and the internet edge from your step 13 map. An isolated host scores risk 0, so an unreachable critical sinks below a reachable medium.

## Tests

`npm test` (node's own test runner, no network): nmap parsing, Nuclei JSONL with a broken line, duplicate-CVE grouping across both tools, and the ranking rule (a reachable customer-data medium beats an isolated critical).
