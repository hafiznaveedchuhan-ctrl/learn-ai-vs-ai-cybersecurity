// WatchDesk: one Durable Object per company, named "org:<orgId>" from the verified company (the ingest key's
// company, checked again by the queue consumer), never from anything in an alert or a request.
//
// Why one object per company: a Durable Object runs one instance per name, anywhere in the world, with its own
// strongly consistent storage. So everything here is decided in one place for one company: which cases are open,
// how many investigations run at once (the company's rate limit), and who is on call. Two consumers filing at the
// same moment can't both start "the second of two" investigations, and one company's flood can't use up another
// company's limit, because each company has its own desk.
//
// The desk also runs the investigations, on Pi Durable, with the harness's storage in this object's SQLite. Every
// step of an investigation is committed before the next, so a desk that is evicted or crashes mid-run resumes from
// the last step when it wakes (alarm or next call), and never starts the case over.
import { DurableObject } from "cloudflare:workers";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { createModels, type Models } from "@earendil-works/pi-ai/models";
import { anthropicProvider } from "@earendil-works/pi-ai/providers/anthropic";
import { createRegistry, Harness, type Wake } from "@earendil-works/pi-durable";
import { openDurableObjectSqliteStorage } from "@earendil-works/pi-durable/storage/sqlite/cloudflare";
import { INSTRUCTIONS, investigationTools, workerCaller } from "./tools.ts";
import { withTenant } from "../tenant.ts";
import * as cases from "../cases/cases.ts";
import { INVESTIGATION_MODEL, MAX_TURNS } from "./model.ts";

type DeskEnv = { NEON: Hyperdrive; ANTHROPIC_API_KEY?: string };
export type Company = { orgId: string; orgSlug: string };
export type FiledCase = { number: string; title: string; severity: "low" | "medium" | "high" | "critical" };
export type DeskStatus = {
	company: Company | null;
	openCases: number;
	investigations: Record<"waiting" | "running" | "done" | "failed" | "skipped", number>;
	maxRunning: number;
	onCall: { userId: string; name: string; until: string }[];
	modelReady: boolean;
	usage: { inputTokens: number; outputTokens: number; costUsd: number };
};

const ctx = BACKGROUND_CONTEXT;
const RANK: Record<string, number> = { critical: 4, high: 3, medium: 2, low: 1 };
const DEFAULT_MAX_RUNNING = 2;

// Tests replace the model with a scripted one. Never set outside tests.
let testModels: Models | undefined;
export function useTestModels(models: Models | undefined) {
	testModels = models;
}

export class WatchDesk extends DurableObject<DeskEnv> {
	#sql: SqlStorage;
	#harness: Harness | undefined;
	#opening: Promise<Harness> | undefined;
	#watching = new Set<string>();

	constructor(state: DurableObjectState, env: DeskEnv) {
		super(state, env);
		this.#sql = state.storage.sql;
		state.blockConcurrencyWhile(async () => {
			this.#sql.exec(`CREATE TABLE IF NOT EXISTS desk (key TEXT PRIMARY KEY, value TEXT NOT NULL)`);
			this.#sql.exec(`CREATE TABLE IF NOT EXISTS open_cases (number TEXT PRIMARY KEY, title TEXT NOT NULL, severity TEXT NOT NULL, filed_at INTEGER NOT NULL)`);
			this.#sql.exec(`CREATE TABLE IF NOT EXISTS investigations (
				number TEXT PRIMARY KEY, state TEXT NOT NULL, rank INTEGER NOT NULL, requested_at INTEGER NOT NULL,
				started_at INTEGER, finished_at INTEGER, conversation_id TEXT, submission_id TEXT, note TEXT)`);
			this.#sql.exec(`CREATE TABLE IF NOT EXISTS on_call (user_id TEXT PRIMARY KEY, name TEXT NOT NULL, until INTEGER NOT NULL)`);
		});
	}

	// --- company -------------------------------------------------------------------------------------------------

	// The first call names the desk's company; every later call must name the same one. The name of the object
	// (org:<orgId>) already ties it to one company; this is the second check, inside the object.
	#bind(company: Company): Company {
		const row = this.#sql.exec<{ value: string }>(`SELECT value FROM desk WHERE key = 'company'`).toArray()[0];
		if (!row) {
			this.#sql.exec(`INSERT INTO desk (key, value) VALUES ('company', ?)`, JSON.stringify(company));
			return company;
		}
		const bound = JSON.parse(row.value) as Company;
		if (bound.orgId !== company.orgId) throw new Error("this desk belongs to another company");
		return bound;
	}
	#company(): Company | null {
		const row = this.#sql.exec<{ value: string }>(`SELECT value FROM desk WHERE key = 'company'`).toArray()[0];
		return row ? (JSON.parse(row.value) as Company) : null;
	}
	#maxRunning(): number {
		const row = this.#sql.exec<{ value: string }>(`SELECT value FROM desk WHERE key = 'max_running'`).toArray()[0];
		return row ? Number(row.value) : DEFAULT_MAX_RUNNING;
	}

	// --- what the queue consumer and the sweep call --------------------------------------------------------------

	async casesFiled(company: Company, filed: FiledCase[]): Promise<void> {
		this.#bind(company);
		const now = Date.now();
		for (const c of filed) {
			this.#sql.exec(`INSERT OR IGNORE INTO open_cases (number, title, severity, filed_at) VALUES (?, ?, ?, ?)`, c.number, c.title, c.severity, now);
			this.#sql.exec(
				`INSERT OR IGNORE INTO investigations (number, state, rank, requested_at) VALUES (?, 'waiting', ?, ?)`,
				c.number, RANK[c.severity] ?? 1, now,
			);
		}
		await this.#pump();
	}

	// The sweep grouped these cases into a pattern case: they are no longer open, and one investigation of the
	// pattern replaces theirs (any that has not started yet is skipped).
	async casesGrouped(company: Company, grouped: string[]): Promise<void> {
		this.#bind(company);
		for (const n of grouped) {
			this.#sql.exec(`DELETE FROM open_cases WHERE number = ?`, n);
			this.#sql.exec(`UPDATE investigations SET state = 'skipped', note = 'grouped by the sweep' WHERE number = ? AND state = 'waiting'`, n);
		}
	}

	async setOnCall(company: Company, people: { userId: string; name: string; until: string }[]): Promise<void> {
		this.#bind(company);
		this.#sql.exec(`DELETE FROM on_call`);
		for (const p of people) this.#sql.exec(`INSERT INTO on_call (user_id, name, until) VALUES (?, ?, ?)`, p.userId, p.name.slice(0, 80), Date.parse(p.until));
	}

	// The company's rate limit: how many investigations may run at once.
	async setMaxRunning(company: Company, n: number): Promise<void> {
		this.#bind(company);
		if (!Number.isInteger(n) || n < 1 || n > 10) throw new Error("max running must be 1 to 10");
		this.#sql.exec(`INSERT INTO desk (key, value) VALUES ('max_running', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value`, String(n));
		await this.#pump();
	}

	async status(company: Company): Promise<DeskStatus> {
		this.#bind(company);
		const counts = { waiting: 0, running: 0, done: 0, failed: 0, skipped: 0 };
		for (const r of this.#sql.exec<{ state: keyof typeof counts; n: number }>(`SELECT state, count(*) AS n FROM investigations GROUP BY state`)) counts[r.state] = r.n;
		const now = Date.now();
		const usage = this.#sql.exec<{ value: string }>(`SELECT value FROM desk WHERE key = 'usage'`).toArray()[0];
		return {
			company: this.#company(),
			openCases: this.#sql.exec<{ n: number }>(`SELECT count(*) AS n FROM open_cases`).one().n,
			investigations: counts,
			maxRunning: this.#maxRunning(),
			onCall: this.#sql
				.exec<{ user_id: string; name: string; until: number }>(`SELECT user_id, name, until FROM on_call WHERE until > ? ORDER BY name`, now)
				.toArray()
				.map((p) => ({ userId: p.user_id, name: p.name, until: new Date(p.until).toISOString() })),
			modelReady: this.#models() !== undefined,
			usage: usage ? JSON.parse(usage.value) : { inputTokens: 0, outputTokens: 0, costUsd: 0 },
		};
	}

	async investigation(company: Company, number: string) {
		this.#bind(company);
		return this.#sql.exec(`SELECT number, state, started_at, finished_at, note FROM investigations WHERE number = ?`, number).toArray()[0] ?? null;
	}

	// --- investigations ------------------------------------------------------------------------------------------

	#models(): Models | undefined {
		if (testModels) return testModels;
		const key = this.env.ANTHROPIC_API_KEY;
		if (!key) return undefined; // no key yet: cases wait, nothing is sent anywhere
		const models = createModels({
			authContext: { env: async (name) => (name === "ANTHROPIC_API_KEY" ? key : undefined), fileExists: async () => false },
		});
		models.setProvider(anthropicProvider());
		return models;
	}

	async #open(): Promise<Harness | undefined> {
		if (this.#harness) return this.#harness;
		const models = this.#models();
		const company = this.#company();
		if (!models || !company) return undefined;
		this.#opening ??= (async () => {
			const registry = createRegistry();
			registry.install(investigationTools(workerCaller(company.orgId, company.orgSlug), this.env.NEON));
			const storage = await openDurableObjectSqliteStorage(this.ctx.storage, { prefix: "pi_" });
			const onWake = (wake: Wake) => void this.#arm(wake).catch(() => this.ctx.abort("alarm write failed"));
			// Read at every use, so a key set later (or a test's scripted model) reaches runs already open.
			const live = () => this.#models() ?? models;
			const h = await Harness.open(storage, { models: live, registry, onWake, settings: { retry: { maxRetries: 2 } } }, ctx);
			await this.#arm(h.wake());
			h.resume(); // anything a lost instance left half done
			this.#harness = h;
			return h;
		})().finally(() => {
			this.#opening = undefined;
		});
		return this.#opening;
	}

	async #arm(wake: Wake): Promise<void> {
		const heartbeat = wake.active ? Date.now() + 60_000 : undefined;
		const at = heartbeat === undefined || wake.at === undefined ? (heartbeat ?? wake.at) : Math.min(heartbeat, wake.at);
		if (at === undefined) await this.ctx.storage.deleteAlarm();
		else await this.ctx.storage.setAlarm(at);
	}

	// Starts or continues the company's investigations now (what the alarm does). Safe to call at any time.
	async wake(company: Company): Promise<void> {
		this.#bind(company);
		await this.alarm();
	}

	override async alarm(): Promise<void> {
		const h = await this.#open();
		if (!h) return;
		await this.#arm({ ...h.wake(), active: true });
		h.resume();
		await this.#pump();
	}

	// Starts waiting investigations, most severe first, while fewer than the company's limit are running, and
	// follows every running one (also those a lost instance started) until it settles.
	async #pump(): Promise<void> {
		if (!this.#models()) return; // no model key (yet): cases wait
		const h = await this.#open();
		if (!h) return;
		for (const r of this.#sql.exec<{ number: string; submission_id: string }>(`SELECT number, submission_id FROM investigations WHERE state = 'running'`).toArray()) {
			this.#follow(h, r.number, r.submission_id);
		}
		for (;;) {
			const running = this.#sql.exec<{ n: number }>(`SELECT count(*) AS n FROM investigations WHERE state = 'running'`).one().n;
			if (running >= this.#maxRunning()) return;
			const next = this.#sql
				.exec<{ number: string }>(`SELECT number FROM investigations WHERE state = 'waiting' ORDER BY rank DESC, requested_at, number LIMIT 1`)
				.toArray()[0];
			if (!next) return;
			await this.#start(h, next.number);
		}
	}

	async #start(h: Harness, number: string): Promise<void> {
		this.#sql.exec(`UPDATE investigations SET state = 'running', started_at = ? WHERE number = ?`, Date.now(), number);
		await this.#arm({ ...h.wake(), active: true });
		const conversation = await h.createConversation(
			{ ownership: { kind: "ownerless" }, agent: { model: INVESTIGATION_MODEL, instructions: INSTRUCTIONS, maxTurns: MAX_TURNS } },
			ctx,
		);
		// The request id makes this submission once only: starting the same case again finds the same submission.
		const submission = await conversation.submit({ type: "input", content: `Investigate case ${number}.`, requestId: `investigate:${number}` }, ctx);
		this.#sql.exec(`UPDATE investigations SET conversation_id = ?, submission_id = ? WHERE number = ?`, conversation.id, submission.id, number);
		this.#follow(h, number, String(submission.id));
	}

	#follow(h: Harness, number: string, submissionId: string): void {
		if (this.#watching.has(number)) return;
		this.#watching.add(number);
		const done = (async () => {
			const s = await h.submission(submissionId as never, ctx);
			if (!s) throw new Error("submission not found");
			const settled = await s.wait(ctx);
			// Done means a summary is on the case. A run that answered without writing one has not done its job.
			const ok = settled.status === "done" && (await this.#hasSummary(number));
			this.#sql.exec(
				`UPDATE investigations SET state = ?, finished_at = ?, note = ? WHERE number = ?`,
				ok ? "done" : "failed", Date.now(), ok ? null : "the run ended without a summary; a person should look", number,
			);
			await this.#recordUsage(h);
		})()
			.catch((err) => {
				console.log(JSON.stringify({ desk: "investigation failed", number, error: String(err).slice(0, 300) }));
				this.#sql.exec(`UPDATE investigations SET state = 'failed', note = ? WHERE number = ? AND state = 'running'`, String(err).slice(0, 200), number);
			})
			.finally(() => {
				this.#watching.delete(number);
				void this.#pump().catch(() => {});
			});
		this.ctx.waitUntil(done);
	}

	async #hasSummary(number: string): Promise<boolean> {
		const company = this.#company();
		if (!company) return false;
		const caller = workerCaller(company.orgId, company.orgSlug);
		const n = Number(number.slice(2));
		return withTenant(this.env.NEON, caller, async (sql) => {
			const r = await cases.getCase(sql, n);
			return r.ok && typeof (r.data as { summary?: unknown }).summary === "string";
		});
	}

	async #recordUsage(h: Harness): Promise<void> {
		const u = await h.usage(ctx);
		let inputTokens = 0;
		let outputTokens = 0;
		let costUsd = 0;
		for (const m of Object.values(u.models ?? {}) as { input?: number; output?: number; cost?: { total?: number } }[]) {
			inputTokens += m.input ?? 0;
			outputTokens += m.output ?? 0;
			costUsd += m.cost?.total ?? 0;
		}
		this.#sql.exec(
			`INSERT INTO desk (key, value) VALUES ('usage', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
			JSON.stringify({ inputTokens, outputTokens, costUsd }),
		);
	}

	// Tests only: kills this instance mid-work, as an eviction or a crash would. The next call starts a new instance,
	// which opens the harness from storage and resumes.
	async crashForTest(): Promise<void> {
		this.ctx.abort("killed by a test");
	}
}
