import { bindings, defineConfig, exports, triggers } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

// Sentinel, step 12: a worker that wakes. POST /ingest (step 9, now with a per-company ingest key) puts each alert
// on the ALERTS queue; the queue consumer files it once; one WatchDesk Durable Object per company runs the
// investigations (Pi Durable) and holds the open cases, the rate limit and who is on call; a cron sweep every
// 15 minutes groups related alerts. MCP at /mcp (steps 10 and 11) behind real sign-in.
// D1: sign-in data and ingest keys (AUTH_DB), refused alerts (QUARANTINE). Neon, through Hyperdrive (NEON):
// cases, alerts, evidence and the audit trail, with row-level security forced on every table.
export default defineConfig({
	worker: {
		name: "sentinel-step-12",
		compatibilityDate: "2026-12-31",
		compatibilityFlags: ["nodejs_compat"],
		entrypoint,
		observability: {
			enabled: true,
			logs: { enabled: true },
		},
		triggers: [
			// Three tries, then the dead-letter queue: a message that keeps failing waits there for a person.
			triggers.queue({ name: "sentinel-alerts", deadLetterQueue: "sentinel-alerts-dlq", maxRetries: 3, maxBatchSize: 100, maxBatchTimeout: 5 }),
			triggers.scheduled({ schedule: "*/15 * * * *" }),
		],
		env: {
			QUARANTINE: bindings.d1({ name: "sentinel-quarantine" }),
			// Better Auth's tables (migrations/d1-auth) and the ingest keys' hashes. Nothing else goes in this database.
			AUTH_DB: bindings.d1({ name: "sentinel-auth" }),
			// The Hyperdrive config you create yourself (step 11 README, instruction 4). Put its ID here.
			NEON: bindings.hyperdrive({ id: "PASTE-HYPERDRIVE-ID" }),
			ALERTS: bindings.queue({ name: "sentinel-alerts" }),
			BETTER_AUTH_URL: bindings.text("https://sentinel-step-12.hnaveed264.workers.dev"),
			// Set with `npx cf workers secrets update BETTER_AUTH_SECRET`, in your own terminal.
			BETTER_AUTH_SECRET: bindings.secret(),
			// The model's key, set the same way. Until it is set, cases are filed and wait; no investigation runs.
			ANTHROPIC_API_KEY: bindings.secret(),
		},
		exports: {
			WatchDesk: exports.durableObject({ storage: "sqlite" }),
		},
	},
});
