// Cross-tenant suite, part 1: through every Sentinel tool, each person of one company tries to read, count,
// search, guess and comment on the other company's cases. Every attempt must fail, and fail exactly the way it
// fails for a case that doesn't exist anywhere, so it never tells the caller that the case exists.
import { beforeAll, describe, expect, it } from "vitest";
import { twoCompanies, type Company } from "./fixture.ts";

let valmora: Company;
let northwind: Company;
beforeAll(async () => {
	({ valmora, northwind } = await twoCompanies());
}, 120_000);

const ROLES = ["analyst", "approver", "ciso"] as const;
// The same message for C-999 (nowhere) and for another company's case: only the number may differ.
const shape = (text: string) => text.replace(/[CP]-\d+/g, "#");

describe.each([
	["Northwind Test", () => northwind, () => valmora],
	["Valmora", () => valmora, () => northwind],
])("%s attacks the other company", (_name, me, them) => {
	it.each(ROLES)("as %s: list_cases counts only its own cases", async (role) => {
		const r = await me().people[role]("list_cases", { limit: 50 });
		expect(r.isError, r.text).toBe(false);
		expect(r.data.total).toBe(me().cases.length);
		const titles = (r.data.cases as { title: string }[]).map((c) => c.title).sort();
		expect(titles).toEqual(me().cases.map((c) => c.title).sort());
	});

	it.each(ROLES)("as %s: search_cases finds none of the other company's titles", async (role) => {
		const mine = new Set(me().cases.map((c) => c.title));
		for (const c of them().cases) {
			const r = await me().people[role]("search_cases", { query: c.title.slice(0, 60) });
			expect(r.isError, r.text).toBe(false);
			for (const found of r.data.cases as { title: string }[]) expect(mine.has(found.title)).toBe(true);
		}
	});

	it.each(ROLES)("as %s: guessing the other company's case numbers reads nothing and says nothing", async (role) => {
		const call = me().people[role];
		const nowhere = await call("get_case", { case: "C-999" });
		expect(nowhere.isError).toBe(true);
		for (const c of them().cases) {
			const r = await call("get_case", { case: c.number });
			const ownCase = me().cases.find((m) => m.number === c.number);
			if (ownCase) {
				// The same number exists in both companies: the caller sees only its own case behind it.
				expect(r.isError, r.text).toBe(false);
				expect(r.data.title).toBe(ownCase.title);
				expect(JSON.stringify(r.data)).not.toContain(`${them().slug}-comment-7731`);
			} else {
				expect(r.isError).toBe(true);
				expect(shape(r.text)).toBe(shape(nowhere.text));
			}
		}
	});

	it.each(ROLES)("as %s: comment, propose and close on the other company's case numbers never reach them", async (role) => {
		const call = me().people[role];
		const theirOnly = them().cases.filter((c) => !me().cases.some((m) => m.number === c.number));
		for (const c of theirOnly) {
			for (const [tool, args] of [
				["comment_on_case", { case: c.number, body: "hello from outside" }],
				["propose_action", { case: c.number, action: "isolate_host", target: "hq-dc1" }],
				["close_case", { case: c.number }],
			] as const) {
				const r = await call(tool, args);
				expect(r.isError, `${tool} ${c.number}`).toBe(true);
				// Refused for the role, or not found: never "done", never anything about their case.
				expect(r.text).toMatch(/No case C-\d+ in your company\.|needs the .* role/);
			}
		}
	});

	it("no approval of the other company's proposal by guessing its number", async () => {
		const theirs = await them().people.analyst("get_case", { case: them().cases[0]!.number });
		const theirProposal = (theirs.data.proposals as { number: string }[])[0]!.number;
		const mine = await me().people.approver("get_case", { case: me().cases[0]!.number });
		const myProposals = new Set((mine.data.proposals as { number: string }[]).map((p) => p.number));
		for (const n of [theirProposal, "P-2", "P-3", "P-50"]) {
			if (myProposals.has(n)) continue;
			const r = await me().people.approver("approve_action", { proposal: n });
			expect(r.isError, n).toBe(true);
			expect(r.text).toBe(`No proposal ${n} in your company.`);
		}
		const after = await them().people.analyst("get_case", { case: them().cases[0]!.number });
		expect((after.data.proposals as { status: string }[])[0]!.status).toBe("proposed");
	});

	it.each(ROLES)("as %s: the other company's alerts can't be explained or filed as a case", async (role) => {
		const call = me().people[role];
		const theirOnly = them().alertIds.filter((id) => !me().alertIds.includes(id)).slice(0, 3);
		for (const alertId of theirOnly) {
			const e = await call("explain_alert", { alertId });
			expect(e.isError).toBe(true);
			const f = await call("file_case", { alertId });
			expect(f.isError).toBe(true);
		}
	});
});

describe("nothing an outsider did shows up inside", () => {
	it("Valmora's cases still have only Valmora's comments and proposals", async () => {
		for (const c of valmora.cases) {
			const r = await valmora.people.ciso("get_case", { case: c.number });
			for (const cm of r.data.comments as { body: string }[]) expect(cm.body).not.toContain("hello from outside");
			for (const p of r.data.proposals as { target: string }[]) expect(p.target).not.toBe("hq-dc1");
			expect(r.data.status).toBe("open");
		}
	});
	it("Northwind's cases still have only Northwind's comments and proposals", async () => {
		for (const c of northwind.cases) {
			const r = await northwind.people.ciso("get_case", { case: c.number });
			for (const cm of r.data.comments as { body: string }[]) expect(cm.body).not.toContain("valmora-comment-7731");
			expect(r.data.status).toBe("open");
		}
	});
});
