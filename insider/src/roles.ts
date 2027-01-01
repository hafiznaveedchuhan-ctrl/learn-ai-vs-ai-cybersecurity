// Roles and what each may do. Maker-checker and break-glass are built on these, using the same role names as
// Better Auth in the live worker. Segregation of duties lives here: who may prepare, who may approve, who may
// use break-glass.
export type Role = "analyst" | "maker" | "checker" | "ops_lead" | "deputy" | "ciso" | "it_admin";

export interface Staff { id: string; roles: Role[] }

export const CAN_PREPARE: Role[] = ["maker", "analyst", "ops_lead", "deputy", "ciso"];
export const CAN_APPROVE: Role[] = ["checker", "ops_lead", "deputy", "ciso"];
// Break-glass (design call 2): senior roles only.
export const CAN_BREAK_GLASS: Role[] = ["ciso", "ops_lead", "deputy"];

export function hasRole(s: Staff, roles: Role[]): boolean {
  return s.roles.some(r => roles.includes(r));
}
