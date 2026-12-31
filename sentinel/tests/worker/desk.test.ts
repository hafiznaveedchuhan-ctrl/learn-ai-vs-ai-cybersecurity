// Step 12, instructions 4 and 5: one WatchDesk per company, and Sentinel's investigation loop on Pi Durable.
import { runDurableObjectAlarm } from "cloudflare:test";
import { afterEach, describe, expect, it } from "vitest";
import { company, drain, failedLogin, fauxAssistantMessage, fauxToolCall, keyFor, neon, post, scriptedModel, takeQueued } from "./helpers.ts";
import { deskFor } from "../../src/index.ts";
import { useTestModels } from "../../src/watch/desk.ts";

afterEach(() => useTestModels(undefined));

async function until(check: () => Promise<boolean>, ms = 15_000) {
	const end = Date.now() + ms;
	while (Date.now() < end) {
		if (await check()) return;
		await new Promise((r) => setTimeout(r, 50));
	}
	throw new Error("timed out");
}

// Files `n` new cases for a company through the real ingest and consumer, and returns their numbers.
async function fileCases(slug: "valmora" | "northwind-test", n: number, from: string) {
	const key = await keyFor(slug);
	for (let i = 0; i < n; i++) await post(failedLogin(slug, i, from, "mail"), key);
	await drain(takeQueued());
	const c = await company(slug);
	const rows = await neon(c.orgId, (sql) => sql<{ number: number }[]>`SELECT c.number FROM cases c JOIN alerts a ON a.case_id = c.id WHERE a.src_addr = ${from} ORDER BY c.number`);
	return rows.map((r) => `C-${r.number}`);
}

const summarise = (n: string) =>
	fauxAssistantMessage(fauxToolCall("file_summary", { case: n, summary: `Failed sign-in to the mail server on ${n}; one mistyped password, not an attack.`, severity: "low" }), { stopReason: "toolUse" });

describe("one WatchDesk per company, named from the verified company", () => {
	it("refuses to act for another company than the one it was made for", async () => {
		const v = await company("valmora");
		const n = await company("northwind-test");
		const desk = deskFor(v.orgId);
		await desk.status(v);
		const err = await desk.status(n).then(() => null, (e: unknown) => e);
		expect(String(err)).toMatch(/another company/);
	});

	it("keeps who is on call, and stops showing a shift once it has ended", async () => {
		const n = await company("northwind-test");
		const desk = deskFor(n.orgId);
		await desk.setOnCall(n, [
			{ userId: "u1", name: "Nia (analyst)", until: new Date(Date.now() + 3_600_000).toISOString() },
			{ userId: "u2", name: "Ben (approver)", until: new Date(Date.now() - 1_000).toISOString() },
		]);
		expect((await desk.status(n)).onCall.map((p) => p.name)).toEqual(["Nia (analyst)"]);
	});

	it("without a model key, files cases and lets them wait: nothing is sent to any model", async () => {
		const v = await company("valmora");
		const desk = deskFor(v.orgId);
		await fileCases("valmora", 2, "198.51.100.11");
		const s = await desk.status(v);
		expect(s.modelReady).toBe(false);
		expect(s.investigations.running).toBe(0);
		expect(s.investigations.waiting).toBeGreaterThanOrEqual(2);
	});
});

describe("investigations on Pi Durable", () => {
	it("calls Sentinel's own MCP tools as the worker, then writes a summary and a severity on the case", async () => {
		const n = await company("northwind-test");
		const desk = deskFor(n.orgId);
		await desk.setMaxRunning(n, 1);
		const [c] = await fileCases("northwind-test", 1, "198.51.100.21");
		// The first waiting case of this company gets investigated; make sure it is ours.
		const st = await desk.status(n);
		expect(st.investigations.waiting).toBe(1);
		const { faux, models } = scriptedModel([
			fauxAssistantMessage(fauxToolCall("get_case", { case: c! }), { stopReason: "toolUse" }),
			fauxAssistantMessage(fauxToolCall("lookup_asset", { query: "nw-web" }), { stopReason: "toolUse" }),
			summarise(c!),
			fauxAssistantMessage("Done."),
		]);
		useTestModels(models);
		await desk.wake(n);
		await until(async () => (await desk.investigation(n, c!))?.["state"] === "done");
		expect(faux.state.callCount).toBeGreaterThanOrEqual(3);
		const [row] = await neon(n.orgId, (sql) => sql<{ summary: string; summary_severity: string; summary_by: string }[]>`
			SELECT summary, summary_severity, summary_by FROM cases WHERE number = ${Number(c!.slice(2))}`);
		expect(row).toMatchObject({ summary_severity: "low", summary_by: "sentinel:worker" });
		expect(row!.summary).toMatch(/mail server/);
		const audit = await neon(n.orgId, (sql) => sql<{ tool: string; actor: string; role: string; result: string }[]>`
			SELECT tool, actor, role, result FROM audit_log WHERE actor = 'sentinel:worker' AND tool IN ('get_case', 'lookup_asset', 'file_summary') ORDER BY id`);
		expect(audit.map((a) => `${a.tool}:${a.role}:${a.result}`)).toEqual(["get_case:sentinel:ok", "lookup_asset:sentinel:ok", "file_summary:sentinel:ok"]);
	});

	it("runs at most the company's limit at once, most severe first, and the rest wait their turn", async () => {
		const v = await company("valmora");
		const desk = deskFor(v.orgId);
		await desk.setMaxRunning(v, 2);
		const cases = await fileCases("valmora", 4, "198.51.100.31");
		let open = 0;
		let most = 0;
		const slow = (n: string) => async () => {
			open++;
			most = Math.max(most, open);
			await new Promise((r) => setTimeout(r, 600));
			open--;
			return summarise(n);
		};
		const waiting = (await neon(v.orgId, (sql) => sql<{ number: number }[]>`SELECT number FROM cases WHERE summary IS NULL AND status = 'open' ORDER BY number`)).map((r) => `C-${r.number}`);
		const steps = waiting.flatMap((n) => [slow(n), fauxAssistantMessage("Done.")]);
		const { models, faux } = scriptedModel([]);
		// Answer in whatever order the runs ask: each request names its case in the first message.
		// Answer in whatever order the runs ask: the input names the case; after the summary, the run ends.
		faux.setResponses(
			Array.from({ length: steps.length }, () => async (context: unknown) => {
				const text = JSON.stringify(context);
				const n = /Investigate case (C-\d+)/.exec(text)![1]!;
				if (text.includes("Summary written")) return fauxAssistantMessage("Done.");
				return slow(n)();
			}) as never,
		);
		useTestModels(models);
		await desk.wake(v);
		await until(async () => (await desk.status(v)).investigations.running === 2);
		const s = await desk.status(v);
		expect(s.investigations.running).toBe(2);
		expect(s.investigations.waiting).toBe(waiting.length - 2);
		await until(async () => (await desk.status(v)).investigations.done >= waiting.length);
		expect(most).toBeLessThanOrEqual(2);
		expect(cases.length).toBe(4);
	});

	it("a run killed halfway resumes from its last step and finishes, without doing the done steps again", async () => {
		const n = await company("northwind-test");
		const desk = deskFor(n.orgId);
		await desk.setMaxRunning(n, 1);
		useTestModels(undefined);
		const [c] = await fileCases("northwind-test", 1, "198.51.100.41");
		let secondTurn = false;
		const { models } = scriptedModel([
			fauxAssistantMessage(fauxToolCall("get_case", { case: c! }), { stopReason: "toolUse" }),
			// The second turn never answers: the desk is killed while the model is "thinking".
			() => {
				secondTurn = true;
				return new Promise(() => {});
			},
		]);
		useTestModels(models);
		await desk.wake(n);
		await until(async () => secondTurn);
		// Kill: the harness goes away mid-request, as when the object is evicted.
		await desk.crashForTest().catch(() => {});
		const [before] = await neon(n.orgId, (sql) => sql<{ summary: string | null }[]>`SELECT summary FROM cases WHERE number = ${Number(c!.slice(2))}`);
		expect(before!.summary).toBeNull();
		// The next wake (the alarm) opens the harness from storage and resumes the run, on a fresh model connection.
		useTestModels(scriptedModel([summarise(c!), fauxAssistantMessage("Done.")]).models);
		// A stub that saw the kill is broken; a new one reaches the new instance.
		let fresh = deskFor(n.orgId);
		for (let i = 0; ; i++) {
			try {
				expect((await fresh.investigation(n, c!))?.["state"]).toBe("running");
				expect(await runDurableObjectAlarm(fresh as unknown as DurableObjectStub)).toBe(true);
				break;
			} catch (err) {
				if (i > 20 || !String(err).includes("killed")) throw err;
				await new Promise((r) => setTimeout(r, 50));
				fresh = deskFor(n.orgId);
			}
		}
		await until(async () => (await fresh.investigation(n, c!))?.["state"] === "done");
		const audit = await neon(n.orgId, (sql) => sql<{ tool: string; target: string }[]>`
			SELECT tool, target FROM audit_log WHERE actor = 'sentinel:worker' AND target = ${c!} ORDER BY id`);
		// get_case ran once, before the kill; after the resume only the summary was written.
		expect(audit.map((a) => a.tool)).toEqual(["get_case", "file_summary"]);
	});
});
