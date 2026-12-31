// The ONLY place Sentinel talks to Neon (scripts/check-architecture.ts fails the build if any other file
// imports the database driver). Every query runs inside one transaction that first sets app.tenant_id with
// set_config(..., true), so the setting ends with the transaction and can never leak into the next request
// on a reused connection. The company comes from the verified access token (src/mcp/gate.ts), never from a
// tool's input. Row-level security in Neon then shows and accepts only that company's rows.
import postgres from "postgres";

export type TenantSql = postgres.TransactionSql;

// Who is asking, as proven by the access token. Nothing else may set a company.
export type Caller = Readonly<{ userId: string; orgId: string; orgSlug: string; role: string }>;

type NeonEnv = { NEON: Hyperdrive };

const ORG_ID = /^[A-Za-z0-9_-]{1,64}$/;

// Runs `work` as the caller's company. Opens a short-lived connection (Hyperdrive pools the real ones),
// begins a transaction, sets the company for that transaction only, runs the work and commits.
export async function withTenant<T>(neon: NeonEnv["NEON"], caller: Caller, work: (sql: TenantSql) => Promise<T>): Promise<T> {
	if (!ORG_ID.test(caller.orgId)) throw new Error("refusing a company id that is not a plain id");
	const sql = postgres(neon.connectionString, { max: 1, fetch_types: false, prepare: false, idle_timeout: 5, connect_timeout: 10 });
	try {
		return (await sql.begin(async (tx) => {
			await tx`SELECT set_config('app.tenant_id', ${caller.orgId}, true)`;
			return work(tx);
		})) as T;
	} finally {
		await sql.end({ timeout: 2 });
	}
}
