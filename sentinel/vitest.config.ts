import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

// Tests run inside the Workers runtime (workerd), with the bindings from cloudflare.config.ts, except:
// - BETTER_AUTH_SECRET is a test-only value that signs nothing outside this run;
// - BETTER_AUTH_URL is the test host the requests use;
// - NEON points at a local Postgres for tests (scripts/test-db.sh starts it and loads migrations/neon).
//   Set SENTINEL_TEST_DATABASE_URL to use another throwaway database, never Valmora's real branch.
const testDb = process.env["SENTINEL_TEST_DATABASE_URL"] ?? "postgres://sentinel_worker:tests-only-local@127.0.0.1:5433/sentinel_test";

export default defineConfig(async () => ({
	plugins: [
		cloudflareTest({
			config: true,
			miniflare: {
				bindings: {
					BETTER_AUTH_SECRET: "tests-only-not-a-real-secret-0123456789abcdef",
					BETTER_AUTH_URL: "https://sentinel.test",
					// No model key in tests: investigations run only on the scripted model a test sets (src/watch/desk.ts).
					ANTHROPIC_API_KEY: "",
					// Step 14: the lab bridge's signing key, test-only (the real one is a Worker secret).
					BRIDGE_SIGNING_KEY: "tests-only-bridge-signing-key-0123456789abcdef",
					AUTH_MIGRATIONS: await readD1Migrations("migrations/d1-auth"),
				},
				hyperdrives: { NEON: testDb },
			},
		}),
	],
	test: {
		include: ["test/**/*.test.ts", "tests/**/*.test.ts"],
		setupFiles: ["test/setup.ts"],
		globalSetup: ["tests/global-setup.ts"],
		// The tenant tests share one database; files run one after another so seeding never races.
		fileParallelism: false,
		testTimeout: 60_000,
	},
}));
