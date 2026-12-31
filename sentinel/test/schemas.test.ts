import { describe, expect, it } from "vitest";
import { parseAlert } from "../src/normalise.ts";
import suricata from "./formats/suricata.jsonl?raw";
import syslog from "./formats/syslog.jsonl?raw";
import wazuh from "./formats/wazuh.jsonl?raw";
import day from "./samples/recorded-day.jsonl?raw";

const lines = (s: string) => s.split("\n").filter((l) => l.trim() !== "");

describe("three real formats, three samples each", () => {
	for (const [name, file] of [["suricata", suricata], ["syslog", syslog], ["wazuh", wazuh]] as const) {
		it(`accepts every ${name} sample and normalises it`, () => {
			for (const l of lines(file)) {
				const r = parseAlert(JSON.parse(l));
				expect(r, l.slice(0, 80)).toMatchObject({ ok: true, alert: { source: name } });
				if (r.ok) expect([1, 2, 3, 4]).toContain(r.alert.severity);
			}
		});
	}
	it("maps each tool's severity to Sentinel's 1 to 4 (4 = worst)", () => {
		const s = parseAlert(JSON.parse(lines(suricata)[0]!));
		const w = parseAlert(JSON.parse(lines(wazuh)[1]!));
		expect(s.ok && s.alert.severity).toBe(3); // Suricata 2
		expect(w.ok && w.alert.severity).toBe(4); // Wazuh level 12
	});
});

describe("the recorded day (test/samples, synthetic)", () => {
	it("accepts 540 alerts and refuses the 10 hostile or malformed lines, each with a reason", () => {
		let ok = 0;
		const refused: string[] = [];
		for (const l of lines(day)) {
			let v: unknown;
			try {
				v = JSON.parse(l);
			} catch {
				refused.push("not valid JSON");
				continue;
			}
			const r = parseAlert(v);
			if (r.ok) ok++;
			else refused.push(r.reason);
		}
		expect(refused.every((r) => r.length > 0)).toBe(true);
		expect(refused).toHaveLength(10);
		expect(ok).toBe(540);
	});
});
