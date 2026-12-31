// Step 12, instruction 6: the 15-minute sweep groups related alerts into one case and notes the pattern.
import { describe, expect, it } from "vitest";
import config from "../../cloudflare.config.ts?raw";
import { company, drain, failedLogin, keyFor, neon, post, takeQueued } from "./helpers.ts";
import { deskFor } from "../../src/index.ts";
import { SWEEP, sweepAll } from "../../src/sweep.ts";
import { e } from "./helpers.ts";

const ADDRESS = "198.51.100.77"; // synthetic (TEST-NET-2), the lab's password-spraying source
// The burst is seen between 03:00 and 03:59 on the recorded day, so it is one hour's pattern.
const KEY = `src_addr:${ADDRESS}@2027-03-09T03`;

describe("the 15-minute sweep", () => {
	it("is scheduled every 15 minutes and reads the last hour plus one interval", () => {
		expect(config).toMatch(/triggers\.scheduled\(\{ schedule: "\*\/15 \* \* \* \*" \}\)/);
		expect(SWEEP.windowMinutes).toBe(75);
	});

	it("groups a burst of 40 failed logins from one address into one case, and notes the pattern", async () => {
		const v = await company("valmora");
		const key = await keyFor("valmora");
		for (let i = 0; i < 40; i++) expect((await post(failedLogin("valmora", i, ADDRESS, "mail"), key)).status).toBe(202);
		expect((await drain(takeQueued())).filed).toBe(40);

		const out = await sweepAll(e, deskFor);
		const mine = out.find((o) => o.company === "valmora")!;
		expect(mine.error).toBeUndefined();
		const p = mine.patterns.find((x) => x.key === KEY)!;
		expect(p).toMatchObject({ alerts: 40, isNew: true });
		expect(p.grouped).toHaveLength(40);
		expect(p.note).toMatch(new RegExp(`^40 alerts from ${ADDRESS.replace(/\./g, "\\.")} over \\d+ minutes\\. Most common: `));

		const rows = await neon(v.orgId, (sql) => sql<{ status: string; n: number }[]>`
			SELECT c.status, count(DISTINCT c.id)::int AS n FROM cases c WHERE c.id IN (SELECT case_id FROM alerts WHERE src_addr = ${ADDRESS})
			   OR c.grouped_into IN (SELECT case_id FROM alerts WHERE src_addr = ${ADDRESS}) GROUP BY c.status ORDER BY c.status`);
		expect(rows).toEqual([{ status: "grouped", n: 40 }, { status: "open", n: 1 }]);
		const [onPattern] = await neon(v.orgId, (sql) => sql<{ n: number }[]>`
			SELECT count(*)::int AS n FROM alerts a JOIN cases c ON c.id = a.case_id WHERE c.pattern_key = ${KEY}`);
		expect(onPattern!.n).toBe(40);
	});

	it("groups nothing twice when it runs again", async () => {
		const out = await sweepAll(e, deskFor);
		expect(out.find((o) => o.company === "valmora")!.patterns).toEqual([]);
	});

	it("adds a later alert from the same address to the existing pattern case, not a new one", async () => {
		const v = await company("valmora");
		await post(failedLogin("valmora", 41, ADDRESS, "mail"), await keyFor("valmora"));
		expect((await drain(takeQueued())).filed).toBe(1);
		const out = await sweepAll(e, deskFor);
		const p = out.find((o) => o.company === "valmora")!.patterns.find((x) => x.key === KEY)!;
		expect(p).toMatchObject({ alerts: 41, isNew: false });
		expect(p.grouped).toHaveLength(1);
		const [n] = await neon(v.orgId, (sql) => sql<{ n: number }[]>`SELECT count(*)::int AS n FROM cases WHERE pattern_key = ${KEY}`);
		expect(n!.n).toBe(1);
	});

	it("never groups across companies: the same address at Northwind Test stays Northwind's", async () => {
		const nw = await company("northwind-test");
		const key = await keyFor("northwind-test");
		for (let i = 0; i < 5; i++) await post(failedLogin("northwind-test", i, ADDRESS, "nw-web"), key);
		await drain(takeQueued());
		const out = await sweepAll(e, deskFor);
		const nwp = out.find((o) => o.company === "northwind-test")!.patterns.find((x) => x.key === KEY)!;
		expect(nwp).toMatchObject({ alerts: 5, isNew: true });
		const [mixed] = await neon(nw.orgId, (sql) => sql<{ n: number }[]>`SELECT count(*)::int AS n FROM alerts WHERE src_addr = ${ADDRESS}`);
		expect(mixed!.n).toBe(5); // Northwind sees its own five, not Valmora's 41
	});

	it("leaves two alerts alone: a pattern needs at least five in an hour", async () => {
		const key = await keyFor("valmora");
		await post(failedLogin("valmora", 50, "198.51.100.150", "web"), key);
		await post(failedLogin("valmora", 51, "198.51.100.150", "web"), key);
		await drain(takeQueued());
		const out = await sweepAll(e, deskFor);
		expect(out.find((o) => o.company === "valmora")!.patterns.map((p) => p.key).some((k) => k.startsWith("src_addr:198.51.100.150"))).toBe(false);
	});
});
