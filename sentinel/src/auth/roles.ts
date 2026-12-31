// The three roles from the step 11 design call (step-11-companies-people-and-records/NOTES.md, role table).
// Analyst: read, comment, propose. Approver: also approve (never their own proposal) and close. CISO: also change policy.
// "Never their own proposal" is not a permission: it depends on the proposal, so src/cases/cases.ts checks it.
import { createAccessControl } from "better-auth/plugins/access";
import { defaultStatements } from "better-auth/plugins/organization/access";

export const statements = {
	...defaultStatements,
	case: ["read", "comment", "propose", "approve", "close"],
	policy: ["change"],
} as const;

export const ac = createAccessControl(statements);

export const analyst = ac.newRole({ case: ["read", "comment", "propose"] });
export const approver = ac.newRole({ case: ["read", "comment", "propose", "approve", "close"] });
export const ciso = ac.newRole({
	case: ["read", "comment", "propose", "approve", "close"],
	policy: ["change"],
	// The CISO runs the company in Sentinel: invites people and gives them their roles.
	organization: ["update"],
	member: ["create", "update", "delete"],
	invitation: ["create", "cancel"],
});

export const roles = { analyst, approver, ciso } as const;
export type RoleName = keyof typeof roles;
export const isRoleName = (r: unknown): r is RoleName => typeof r === "string" && Object.hasOwn(roles, r);

type Statements = typeof statements;
export type Permission = { [K in keyof Statements]?: Statements[K][number][] };

// What a role may do, from the same table the organization plugin uses.
export function may(role: RoleName, permission: Permission): boolean {
	return roles[role].authorize(permission as never).success;
}
