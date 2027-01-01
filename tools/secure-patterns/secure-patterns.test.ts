import { test } from "node:test";
import assert from "node:assert/strict";
import { findUser, findUserBroken, type Row } from "./injection.ts";
import { getAccount, getAccountBroken, Forbidden, type Account, type Session } from "./access-control.ts";
import { encodeHtml, sanitiseBroken, securityHeaders, CONTENT_SECURITY_POLICY } from "./xss.ts";

// --- Injection ---
test("broken: concatenated SQL lets an injection string log in as anyone", () => {
	const seen: string[] = [];
	findUserBroken((sql) => {
		seen.push(sql);
		return [{ id: "1", email: "a" }];
	}, "' OR '1'='1' --");
	assert.match(seen[0], /OR '1'='1'/); // the payload reached the SQL text — the hole
});

test("fixed: the value is a bound parameter, never in the SQL text, and bad shape is rejected", () => {
	let boundSql = "";
	let boundParams: unknown[] = [];
	const run = (sql: string, params: unknown[]): Row[] => {
		boundSql = sql;
		boundParams = params;
		return [{ id: "1", email: params[0] as string }];
	};
	findUser(run, "alice@valmora.test");
	assert.ok(!boundSql.includes("alice@valmora.test")); // not in the SQL
	assert.deepEqual(boundParams, ["alice@valmora.test"]); // passed as data
	assert.throws(() => findUser(run, "' OR '1'='1' --"), /email/); // rejected before the query
});

// --- Broken access control ---
const db = new Map<string, Account>([
	["acc-alice", { id: "acc-alice", ownerId: "alice", balance: 100 }],
	["acc-bob", { id: "acc-bob", ownerId: "bob", balance: 9000 }],
]);
const alice: Session = { userId: "alice", role: "customer" };

test("broken: any signed-in user can read any account by id (IDOR)", () => {
	assert.equal(getAccountBroken(db, "acc-bob")?.balance, 9000);
});

test("fixed: a customer reads only their own; another's is forbidden", () => {
	assert.equal(getAccount(db, alice, "acc-alice").balance, 100);
	assert.throws(() => getAccount(db, alice, "acc-bob"), Forbidden);
	assert.throws(() => getAccount(db, alice, "acc-does-not-exist"), Forbidden); // no existence leak
	assert.equal(getAccount(db, { userId: "x", role: "staff" }, "acc-bob").balance, 9000); // staff may
});

// --- XSS ---
test("broken: filtering the word 'script' misses onerror= and <svg>", () => {
	const payload = '<img src=x onerror="steal()">';
	assert.equal(sanitiseBroken(payload), payload); // unchanged: it runs in the browser
});

test("fixed: output is encoded to text, and a strict CSP is set", () => {
	const out = encodeHtml('<script>steal()</script>');
	assert.ok(!out.includes("<script>") && out.includes("&lt;script&gt;")); // rendered as text
	assert.equal(securityHeaders()["Content-Security-Policy"], CONTENT_SECURITY_POLICY);
	assert.ok(!CONTENT_SECURITY_POLICY.includes("unsafe-inline")); // inline script can't run
});
