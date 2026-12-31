// Helpers for step 12's tests: the two synthetic companies, an ingest key for each, a captured queue,
// and the consumer fed with what /ingest put on the queue.
import { env, exports } from "cloudflare:workers";
import { fauxAssistantMessage, fauxProvider, fauxToolCall, type FauxResponseStep } from "@earendil-works/pi-ai/providers/faux";
import { createModels } from "@earendil-works/pi-ai/models";
import postgres from "postgres";
import { seed, type Slug } from "../helpers.ts";
import { makeKey } from "../../src/ingest/keys.ts";
import { deskFor, outbox } from "../../src/index.ts";
import { consume, type ConsumerEnv } from "../../src/queue/consumer.ts";
import type { AlertMessage } from "../../src/queue/message.ts";
import { INVESTIGATION_MODEL } from "../../src/watch/model.ts";

export const e = env as unknown as ConsumerEnv & { QUARANTINE: D1Database; NEON: Hyperdrive };

export async function company(slug: Slug) {
	await seed();
	const row = await e.AUTH_DB.prepare(`SELECT id AS orgId, slug AS orgSlug FROM organization WHERE slug = ?`).bind(slug).first<{ orgId: string; orgSlug: string }>();
	if (!row) throw new Error(`no company ${slug}`);
	return row;
}

const keys = new Map<string, string>();
export async function keyFor(slug: Slug): Promise<string> {
	if (!keys.has(slug)) keys.set(slug, await makeKey(e.AUTH_DB, (await company(slug)).orgId, "tests"));
	return keys.get(slug)!;
}

// Everything /ingest sends goes here instead of the real queue, so a test decides when the consumer runs.
export const queued: AlertMessage[] = [];
outbox.send = async (m) => {
	queued.push(m);
};

export async function post(body: unknown, key?: string, ip = "192.0.2.10") {
	const headers: Record<string, string> = { "content-type": "application/json", "cf-connecting-ip": ip };
	if (key) headers["authorization"] = `Bearer ${key}`;
	return exports.default.fetch("https://sentinel.test/ingest", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers });
}

export type Delivery = { acked: number; retried: number };

// A message batch as Cloudflare Queues delivers it; ack() and retry() are counted.
export function batchOf(bodies: unknown[], attempts = 1) {
	const d: Delivery = { acked: 0, retried: 0 };
	const messages = bodies.map((body, i) => ({
		id: `m-${i}-${Math.random().toString(36).slice(2)}`,
		timestamp: new Date(),
		body,
		attempts,
		ack: () => void d.acked++,
		retry: () => void d.retried++,
	}));
	const batch = { queue: "sentinel-alerts", messages, ackAll: () => {}, retryAll: () => {} } as unknown as MessageBatch<unknown>;
	return { batch, delivery: d };
}

// Runs the consumer over `bodies` in batches of up to 100, as the queue would (maxBatchSize 100).
export async function drain(bodies: unknown[], env2: ConsumerEnv = e) {
	const total = { filed: 0, duplicates: 0, invalid: 0, unknownCompany: 0, retried: 0, acked: 0 };
	for (let i = 0; i < bodies.length; i += 100) {
		const { batch, delivery } = batchOf(bodies.slice(i, i + 100));
		const r = await consume(batch, env2, deskFor);
		for (const k of ["filed", "duplicates", "invalid", "unknownCompany", "retried"] as const) total[k] += r[k];
		total.acked += delivery.acked;
	}
	return total;
}

export function takeQueued(): AlertMessage[] {
	return queued.splice(0, queued.length);
}

// Reads Neon as the database owner would see one company's rows, for checks only (row-level security still applies).
export async function neon<T>(orgId: string, q: (sql: postgres.TransactionSql) => Promise<T>): Promise<T> {
	const sql = postgres(e.NEON.connectionString, { max: 1, fetch_types: false, prepare: false });
	try {
		return (await sql.begin(async (tx) => {
			await tx`SELECT set_config('app.tenant_id', ${orgId}, true)`;
			return q(tx);
		})) as T;
	} finally {
		await sql.end({ timeout: 2 });
	}
}

// A scripted model in place of Claude Haiku, under the same provider and model id as the design call's.
export function scriptedModel(steps: FauxResponseStep[] = []) {
	const faux = fauxProvider({ provider: INVESTIGATION_MODEL.provider, models: [{ id: INVESTIGATION_MODEL.modelId, cost: { input: 0.1, output: 0.5, cacheRead: 0, cacheWrite: 0 } }] });
	faux.setResponses(steps);
	const models = createModels();
	models.setProvider(faux.provider);
	return { faux, models };
}
export { fauxAssistantMessage, fauxToolCall };

// A synthetic failed SSH login, as the lab's syslog would send it.
export const failedLogin = (org: string, i: number, from = "198.51.100.77", host = "mail") => ({
	org, synthetic: true, source: "syslog", seq: 90_000 + i,
	event: { raw: `<38>1 2027-03-09T03:${String(i % 60).padStart(2, "0")}:${String((i * 7) % 60).padStart(2, "0")}Z ${host}.valmora.lab sshd 1${i} - - Failed password for staff${i} from ${from} port 4${i}00 ssh2 (synthetic)` },
});
