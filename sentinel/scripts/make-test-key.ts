// Prints a bootcamp test key for /mcp. Run it in your own terminal, never in a chat:
//   MCP_TEST_KEY_SECRET=... node scripts/make-test-key.ts valmora 24
// (company, then hours until it expires; default valmora, 24 hours). The secret must be the same one the
// Worker has (.dev.vars locally, `cf workers secrets update MCP_TEST_KEY_SECRET` when deployed).
import { makeKey } from "../src/mcp/auth.ts";

const secret = process.env.MCP_TEST_KEY_SECRET;
if (!secret || secret.length < 32) {
	console.error("Set MCP_TEST_KEY_SECRET (at least 32 characters) first.");
	process.exit(1);
}
const org = process.argv[2] ?? "valmora";
const hours = Number(process.argv[3] ?? "24");
if (!Number.isFinite(hours) || hours <= 0 || hours > 168) {
	console.error("Hours must be between 0 and 168.");
	process.exit(1);
}
console.log(await makeKey(secret, org, Math.floor(Date.now() / 1000) + Math.round(hours * 3600)));
