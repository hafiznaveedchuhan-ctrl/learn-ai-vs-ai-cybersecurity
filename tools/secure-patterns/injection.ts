// OWASP A03 Injection. The fix is a parameterised query, not escaping: the database is told "this is data" and
// never parses it as SQL, so no quoting trick reaches the parser. Escaping tries to clean the input and always
// misses a case. Zod rejects input that isn't even the right shape before it reaches the query.
import { z } from "./zod-lite.ts";

export const LoginInput = z.object({
	email: z.string().email().max(254),
	// password is checked for length only; never put it in a query or a log.
	password: z.string().min(1).max(200),
});

export type Row = Record<string, unknown>;
// A query runner that takes the SQL and its parameters apart, like better-sqlite3 / postgres.js / pg do.
export type ParamQuery = (sql: string, params: unknown[]) => Row[];

// BROKEN (do not ship): the email is concatenated into the SQL, so `' OR '1'='1' --` logs in as anyone.
export function findUserBroken(run: (sql: string) => Row[], email: string): Row | undefined {
	return run(`SELECT id, email FROM users WHERE email = '${email}'`)[0];
}

// FIXED: validate the shape, then pass the value as a parameter. The string never reaches the SQL parser.
export function findUser(run: ParamQuery, emailRaw: unknown): Row | undefined {
	const email = z.string().email().max(254).parse(emailRaw);
	return run("SELECT id, email FROM users WHERE email = ?", [email])[0];
}
