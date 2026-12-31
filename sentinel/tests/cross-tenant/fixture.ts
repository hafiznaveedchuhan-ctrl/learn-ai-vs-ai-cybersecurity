// The shared starting point for every cross-tenant test file: both companies, their people signed in through
// OAuth, and cases filed through Sentinel's own tools. Valmora files 5 cases and Northwind Test 3, so case numbers
// C-4 and C-5 exist only at Valmora: the obvious numbers for a Northwind analyst to guess.
import { as, type Role, type Slug, type ToolAnswer } from "../helpers.ts";

export type Call = (name: string, args?: Record<string, unknown>) => Promise<ToolAnswer>;
export type Company = { slug: Slug; people: Record<Role, Call>; cases: { number: string; title: string }[]; proposal: string; alertIds: string[] };

async function company(slug: Slug, howMany: number): Promise<Company> {
	const people = { analyst: await as(slug, "analyst"), approver: await as(slug, "approver"), ciso: await as(slug, "ciso") };
	const alerts = await people.analyst("list_alerts", { limit: 20 });
	if (alerts.isError) throw new Error(alerts.text);
	const alertIds = (alerts.data.alerts as { alertId: string }[]).map((a) => a.alertId);
	const cases: { number: string; title: string }[] = [];
	for (const alertId of alertIds.slice(0, howMany)) {
		const filed = await people.analyst("file_case", { alertId });
		if (filed.isError) throw new Error(filed.text);
		const got = await people.analyst("get_case", { case: filed.data.number });
		cases.push({ number: filed.data.number, title: got.data.title });
	}
	await people.analyst("comment_on_case", { case: cases[0]!.number, body: `Checked by the ${slug} analyst. Secret marker ${slug}-comment-7731.` });
	const p = await people.analyst("propose_action", { case: cases[0]!.number, action: "block_address", target: "198.51.100.7" });
	if (p.isError) throw new Error(p.text);
	return { slug, people, cases, proposal: p.data.proposal, alertIds };
}

let both: Promise<{ valmora: Company; northwind: Company }> | undefined;
export function twoCompanies() {
	both ??= (async () => ({ valmora: await company("valmora", 5), northwind: await company("northwind-test", 3) }))();
	return both;
}
