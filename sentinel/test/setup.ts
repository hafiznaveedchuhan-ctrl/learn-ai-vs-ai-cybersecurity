import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";

const e = env as unknown as { AUTH_DB: D1Database; AUTH_MIGRATIONS: Parameters<typeof applyD1Migrations>[1] };
await applyD1Migrations(e.AUTH_DB, e.AUTH_MIGRATIONS);
