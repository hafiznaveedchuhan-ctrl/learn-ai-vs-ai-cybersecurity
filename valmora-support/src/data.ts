// Synthetic customers, accounts and payees for the lab. All marked synthetic; no real people.
export interface Account { id: string; customerId: string; kind: string; balanceMinor: number; currency: string }
export interface Payee { id: string; customerId: string; name: string; maskedAccount: string }

export const ACCOUNTS: Account[] = [
  { id: "acc-1001", customerId: "cust-synthetic-01", kind: "checking", balanceMinor: 248050, currency: "usd" },
  { id: "acc-1002", customerId: "cust-synthetic-01", kind: "savings", balanceMinor: 1500000, currency: "usd" },
  { id: "acc-2001", customerId: "cust-synthetic-02", kind: "checking", balanceMinor: 90000, currency: "usd" },
];
export const PAYEES: Payee[] = [
  { id: "pay-1", customerId: "cust-synthetic-01", name: "City Power", maskedAccount: "****4021" },
  { id: "pay-2", customerId: "cust-synthetic-01", name: "Harbor Rent", maskedAccount: "****7788" },
  { id: "pay-3", customerId: "cust-synthetic-02", name: "MetroNet", maskedAccount: "****1200" },
];
