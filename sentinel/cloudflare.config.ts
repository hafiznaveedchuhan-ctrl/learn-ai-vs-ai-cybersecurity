import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

// Sentinel, step 11: POST /ingest (step 9), the MCP server at /mcp (step 10), now behind real sign-in.
// D1 holds sign-in data only (AUTH_DB) and step 9's refused alerts (QUARANTINE). Cases, evidence and the
// audit trail live in Neon, reached through Hyperdrive (NEON), with row-level security forced on every table.
export default defineConfig({
	worker: {
		name: "sentinel-step-11",
		compatibilityDate: "2026-12-31",
		compatibilityFlags: ["nodejs_compat"],
		entrypoint,
		observability: {
			enabled: true,
			logs: { enabled: true },
		},
		env: {
			QUARANTINE: bindings.d1({ name: "sentinel-quarantine" }),
			// Better Auth's tables (migrations/d1-auth). Nothing else goes in this database.
			AUTH_DB: bindings.d1({ name: "sentinel-auth" }),
			// The Hyperdrive config you create yourself (step 11 README, instruction 4). Put its ID here.
			NEON: bindings.hyperdrive({ id: "PASTE-HYPERDRIVE-ID" }),
			BETTER_AUTH_URL: bindings.text("https://sentinel-step-11.hnaveed264.workers.dev"),
			// Set with `npx cf workers secrets update BETTER_AUTH_SECRET`, in your own terminal.
			BETTER_AUTH_SECRET: bindings.secret(),
		},
	},
});
