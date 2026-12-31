// Sentinel's case tools. None takes a company or a person: both come from the access token, through `run`.
// A case or proposal that isn't the caller's company's gets the same answer as one that doesn't exist at all.
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Permission } from "../auth/roles.ts";
import * as cases from "../cases/cases.ts";
import type { Caller, TenantSql } from "../tenant.ts";
import { alertById, redact, shortHost } from "./alerts.ts";
import { SEVERITY } from "./explain.ts";
import type { ToolResult } from "./result.ts";

export type Run = (
	tool: string,
	target: string | null,
	permission: Permission | null,
	work: ((sql: TenantSql) => Promise<cases.Outcome<Record<string, unknown>> | ToolResult>) | null,
	render?: (d: Record<string, unknown>) => string,
) => Promise<ToolResult>;

const READ = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;
const WRITE = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } as const;

const CaseNumber = z.string().max(12).describe('A case number from list_cases, for example "C-3".');
const ProposalNumber = z.string().max(12).describe('A proposal number from get_case, for example "P-2".');
const CaseRow = z.object({ number: z.string(), title: z.string(), severity: z.string(), status: z.string(), openedAt: z.string() });


export function registerCaseTools(server: McpServer, caller: Caller, run: Run): void {
	// A malformed number is still a call: it gets its audit row like any other.
	const badCase = (tool: string, s: string) =>
		run(tool, s.slice(0, 12), null, async () => ({ ok: false, result: "invalid", message: `"${s}" is not a case number. Use one like C-3 from list_cases.` }));
	server.registerTool(
		"list_cases",
		{
			title: "List cases",
			description: "Lists this company's cases, newest first, with how many there are in all. Optionally only open or only closed ones.",
			inputSchema: z.object({
				status: z.enum(["open", "closed"]).optional().describe("Only open or only closed cases."),
				limit: z.number().int().min(1).max(50).default(20).describe("How many to return, 1 to 50."),
			}),
			outputSchema: z.object({ total: z.number().int(), cases: z.array(CaseRow) }),
			annotations: READ,
		},
		async ({ status, limit }) =>
			run("list_cases", null, { case: ["read"] }, (sql) => cases.listCases(sql, { status, limit }), (d) => `${(d["cases"] as unknown[]).length} of ${d["total"]} cases.`),
	);

	server.registerTool(
		"search_cases",
		{
			title: "Search cases",
			description: "Finds this company's cases whose title contains the words given, newest first.",
			inputSchema: z.object({ query: z.string().min(2).max(100).describe("Words from the case title.") }),
			outputSchema: z.object({ cases: z.array(CaseRow) }),
			annotations: READ,
		},
		async ({ query }) => run("search_cases", null, { case: ["read"] }, (sql) => cases.searchCases(sql, query, 20), (d) => `${(d["cases"] as unknown[]).length} cases match.`),
	);

	server.registerTool(
		"get_case",
		{
			title: "Get a case",
			description: "Shows one of this company's cases: its evidence, comments and proposed actions.",
			inputSchema: z.object({ case: CaseNumber }),
			annotations: READ,
		},
		async ({ case: c }) => {
			const n = cases.parseCaseNumber(c);
			if (n === undefined) return badCase("get_case", c);
			return run("get_case", `C-${n}`, { case: ["read"] }, (sql) => cases.getCase(sql, n), (d) => `${d["number"]}: ${d["title"]} (${d["status"]}, ${d["severity"]}).`);
		},
	);

	server.registerTool(
		"file_case",
		{
			title: "File a case from an alert",
			description: 'Opens a new case for one of this company\'s alerts (an id like "A-12" from list_alerts), with the alert as its first evidence.',
			inputSchema: z.object({ alertId: z.string().regex(/^A-\d{1,6}$/, "an id like A-123 from list_alerts") }),
			annotations: WRITE,
		},
		async ({ alertId }) => {
			const a = alertById(caller.orgSlug, alertId);
			if (!a) return run("file_case", alertId, { case: ["propose"] }, async () => ({ ok: false, result: "not_found", message: `No alert ${alertId} for this company.` }));
			const title = `${redact(a.title).slice(0, 150)} on ${shortHost(a.host)}`;
			const evidence = `${alertId} at ${a.time} from ${a.source}: ${redact(a.title).slice(0, 300)}`;
			return run("file_case", alertId, { case: ["propose"] }, (sql) => cases.fileCase(sql, caller, { title, severity: SEVERITY[a.severity], alertId, evidence }), (d) => `Filed ${d["number"]}.`);
		},
	);

	server.registerTool(
		"comment_on_case",
		{
			title: "Comment on a case",
			description: "Adds a comment to one of this company's cases.",
			inputSchema: z.object({ case: CaseNumber, body: z.string().min(1).max(2000).describe("The comment.") }),
			annotations: WRITE,
		},
		async ({ case: c, body }) => {
			const n = cases.parseCaseNumber(c);
			if (n === undefined) return badCase("comment_on_case", c);
			return run("comment_on_case", `C-${n}`, { case: ["comment"] }, (sql) => cases.comment(sql, caller, n, body), (d) => `Comment added to ${d["number"]}.`);
		},
	);

	server.registerTool(
		"propose_action",
		{
			title: "Propose an action",
			description: "Proposes a containment action on a case. Nothing runs: a second person with the approver role must approve it.",
			inputSchema: z.object({
				case: CaseNumber,
				action: z.enum(cases.ACTIONS),
				target: z.string().min(1).max(200).regex(/^[A-Za-z0-9.:_@-]+$/, "an address, hostname or account name").describe("What to block, isolate or disable."),
			}),
			annotations: WRITE,
		},
		async ({ case: c, action, target }) => {
			const n = cases.parseCaseNumber(c);
			if (n === undefined) return badCase("propose_action", c);
			return run("propose_action", `C-${n}`, { case: ["propose"] }, (sql) => cases.propose(sql, caller, n, action, target), (d) => `Proposed ${d["proposal"]} on ${d["case"]}; it waits for an approver.`);
		},
	);

	server.registerTool(
		"approve_action",
		{
			title: "Approve a proposed action",
			description: "Approves a proposed action. Approvers and the CISO only, and never your own proposal.",
			inputSchema: z.object({ proposal: ProposalNumber }),
			annotations: WRITE,
		},
		async ({ proposal }) => {
			const p = cases.parseProposalNumber(proposal);
			if (p === undefined)
				return run("approve_action", proposal.slice(0, 12), null, async () => ({ ok: false, result: "invalid", message: `"${proposal}" is not a proposal number. Use one like P-2 from get_case.` }));
			return run("approve_action", `P-${p}`, { case: ["approve"] }, (sql) => cases.approve(sql, caller, p), (d) => `Approved ${d["proposal"]}.`);
		},
	);

	server.registerTool(
		"close_case",
		{
			title: "Close a case",
			description: "Closes one of this company's cases. Approvers and the CISO only.",
			inputSchema: z.object({ case: CaseNumber }),
			annotations: WRITE,
		},
		async ({ case: c }) => {
			const n = cases.parseCaseNumber(c);
			if (n === undefined) return badCase("close_case", c);
			return run("close_case", `C-${n}`, { case: ["close"] }, (sql) => cases.closeCase(sql, caller, n), (d) => `Closed ${d["number"]}.`);
		},
	);

	server.registerTool(
		"set_policy",
		{
			title: "Change company policy",
			description: "Changes one of this company's Sentinel policies. The CISO only.",
			inputSchema: z.object({ key: z.enum(cases.POLICY_KEYS), value: z.string().regex(/^\d{1,4}$/, "a whole number") }),
			annotations: WRITE,
		},
		async ({ key, value }) => run("set_policy", key, { policy: ["change"] }, (sql) => cases.setPolicy(sql, caller, key, value), (d) => `${d["key"]} is now ${d["value"]}.`),
	);
}
