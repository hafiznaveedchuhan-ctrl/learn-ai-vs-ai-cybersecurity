import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

// Sentinel, step 10: POST /ingest (step 9) and the MCP server at /mcp. Refused alerts go to the D1 database below (the design call in
// step-09-typescript-zod-and-your-first-worker/NOTES.md).
export default defineConfig({
	worker: {
		name: "sentinel-step-10",
		compatibilityDate: "2026-12-31",
		compatibilityFlags: ["nodejs_compat"],
		entrypoint,
		observability: {
			enabled: true,
			logs: { enabled: true },
		},
		env: {
			QUARANTINE: bindings.d1({ name: "sentinel-quarantine" }),
			// Signs the bootcamp test keys (step 10 only). Set with `cf workers secrets update MCP_TEST_KEY_SECRET`.
			MCP_TEST_KEY_SECRET: bindings.secret(),
		},
	},
});
