// Before every run: a fresh throwaway database with migrations/neon loaded (scripts/test-db.sh).
import { execFileSync } from "node:child_process";

export default function setup() {
	if (process.env["SENTINEL_TEST_DATABASE_URL"]) return; // someone else's throwaway database, already loaded
	execFileSync("bash", ["scripts/test-db.sh"], { stdio: "inherit" });
}
