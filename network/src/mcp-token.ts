// Makes the READ-ONLY NetBox token that NetBox's MCP server uses (network/mcp/netbox-mcp.sh), once, into
// lab/secrets/netbox-mcp.env (git-ignored). It is never printed. Usage: npm run mcp-token
import { existsSync, writeFileSync } from "node:fs";
import { api } from "./netbox.js";

const file = new URL("../../lab/secrets/netbox-mcp.env", import.meta.url);
if (existsSync(file)) { console.log("lab/secrets/netbox-mcp.env already exists: nothing to do."); process.exit(0); }
const user = (await api<{ results: { id: number }[] }>("GET", "users/users/?username=admin")).results[0];
if (!user) throw new Error("NetBox has no admin user");
const t = await api<Record<string, any>>("POST", "users/tokens/", { user: user.id, write_enabled: false, description: "read-only, for the NetBox MCP server (step 7)" });
const value: string | undefined = t.token && t.key ? `nbt_${t.key}.${t.token}` : t.token ?? t.key;
if (!value) throw new Error(`NetBox answered without a token (fields: ${Object.keys(t).join(", ")})`);
writeFileSync(file, `# Read-only NetBox token for the NetBox MCP server (step 7). Made by network/src/mcp-token.ts. Never commit.\nNETBOX_MCP_TOKEN=${value}\n`, { mode: 0o600 });
console.log(`Read-only token made (write_enabled: ${t.write_enabled}) and saved to lab/secrets/netbox-mcp.env.`);
