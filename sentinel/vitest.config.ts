import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

// Tests run inside the Workers runtime (workerd), with the bindings from cloudflare.config.ts.
// The MCP key secret below is for tests only: it signs nothing that exists outside this run.
export default defineConfig({
	plugins: [
		cloudflareTest({
			config: true,
			miniflare: { bindings: { MCP_TEST_KEY_SECRET: "tests-only-not-a-real-secret-0123456789abcdef" } },
		}),
	],
});
