// Calls the lab's Batfish helper (lab/tools/batfish/ask.sh) and returns its JSON answer. Read-only.
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const ROOT = new URL("../../", import.meta.url);
const NETWORK = new URL("../", import.meta.url);

export interface Flow { Flow: string; Traces: string[]; TraceCount: number }
export function ask<T = any>(folder: string, question: string, params: Record<string, unknown> = {}): T[] {
  const out = execFileSync("lab/tools/batfish/ask.sh", [folder, question, JSON.stringify(params)],
    { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
  return JSON.parse(out) as T[];
}

/**
 * Batfish's view of a folder of IOS configs, under network/checks/.views/<name>/ (git-ignored).
 * - The WireGuard tunnels: Batfish models neither WireGuard nor a VTI without its keys, so each TunnelN becomes a
 *   point-to-point link SerialN with the same address. Routing over the tunnels is then what the lab really does.
 * - newSessions: drops the lines that only let answers through ("established", "echo-reply"). IOS access lists are
 *   stateless, and Batfish would count an answer packet (SYN-ACK) as a way in. Without those lines, a flow that still
 *   gets through can START a connection, which is what the zone questions ask. (The lab's nftables is stateful.)
 */
export function view(folder: string, name: string, newSessions: boolean): string {
  const src = new URL(`${folder}/`, NETWORK);
  const dst = new URL(`checks/.views/${name}/`, NETWORK);
  rmSync(dst, { recursive: true, force: true });
  mkdirSync(dst, { recursive: true });
  for (const f of readdirSync(src).filter((x) => x.endsWith(".cfg"))) {
    let text = readFileSync(new URL(f, src), "utf8")
      .replace(/^ tunnel (source|destination) .*\n/gm, "")
      .replace(/Tunnel(\d+)/g, "Serial$1");
    if (newSessions) text = text.split("\n").filter((l) => !/^ permit .*( established| echo-reply)( log)?$/.test(l)).join("\n");
    writeFileSync(new URL(f, dst), text);
  }
  return `checks/.views/${name}`;
}
export { cpSync };
