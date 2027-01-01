// OWASP A01 Broken access control. Authentication says who you are; authorisation says what you may touch. The
// fix is a server-side check that ties every record to the signed-in user. Hiding the link in the UI is not a
// fix: the attacker sends the request directly, changing the id in the path (IDOR).
export type Session = { userId: string; role: "customer" | "staff" };
export type Account = { id: string; ownerId: string; balance: number };

export class Forbidden extends Error {
	constructor() {
		super("forbidden");
	}
}

// BROKEN (do not ship): returns the account by id with no ownership check, so /api/accounts/<anyone> works.
export function getAccountBroken(db: Map<string, Account>, id: string): Account | undefined {
	return db.get(id);
}

// FIXED: a customer may read only an account they own; staff may read any. The check is on the server, on the
// session the server trusts, never on anything the client sent.
export function getAccount(db: Map<string, Account>, session: Session, id: string): Account {
	const acc = db.get(id);
	if (!acc) throw new Forbidden(); // don't reveal whether the id exists
	if (session.role !== "staff" && acc.ownerId !== session.userId) throw new Forbidden();
	return acc;
}
