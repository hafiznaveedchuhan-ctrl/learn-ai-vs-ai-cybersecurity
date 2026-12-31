import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

// Sentinel, step 9: one route, POST /ingest. Refused alerts go to the D1 database below (the design call in
// step-09-typescript-zod-and-your-first-worker/NOTES.md).
export default defineConfig({
	worker: {
		name: "sentinel-step-09",
		compatibilityDate: "2026-12-31",
		entrypoint,
		observability: {
			enabled: true,
			logs: { enabled: true },
		},
		env: {
			QUARANTINE: bindings.d1({ name: "sentinel-quarantine" }),
		},
	},
});
