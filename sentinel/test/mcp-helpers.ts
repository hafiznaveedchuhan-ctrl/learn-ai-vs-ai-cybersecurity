// Step 10's tool tests, now signed in for real (step 11): a token from the OAuth flow in tests/helpers.ts.
import { rpc as rawRpc, tokenFor } from "../tests/helpers.ts";

// The analyst's access token for the company with this slug.
export const validKey = (org: "valmora" | "northwind-test" = "valmora") => tokenFor(org, "analyst");

// `auth` is a whole Authorization header ("Bearer ..."), as in step 10's tests.
export const rpc = (method: string, params: Record<string, unknown> = {}, auth?: string) => rawRpc(method, params, auth?.replace(/^Bearer /, ""));
export const callTool = (name: string, args: Record<string, unknown>, auth?: string) => rpc("tools/call", { name, arguments: args }, auth);
