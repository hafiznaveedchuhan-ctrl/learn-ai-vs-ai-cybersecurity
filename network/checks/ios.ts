// Reads the interfaces of a folder of generated IOS configs, so the checks know where each zone enters the network.
import { readdirSync, readFileSync } from "node:fs";

export interface IosIf { node: string; name: string; ip?: string; len?: number }
const len = (mask: string) => mask.split(".").reduce((n, o) => n + Number(o).toString(2).replace(/0/g, "").length, 0);
export function interfaces(folder: URL): IosIf[] {
  const out: IosIf[] = [];
  for (const f of readdirSync(folder).filter((x) => x.endsWith(".cfg")).sort()) {
    let node = "", cur: IosIf | null = null;
    for (const l of readFileSync(new URL(f, folder), "utf8").split("\n")) {
      let m: RegExpMatchArray | null;
      if ((m = l.match(/^hostname (\S+)/))) node = m[1]!;
      else if ((m = l.match(/^interface (\S+)/))) { cur = { node, name: m[1]! }; out.push(cur); }
      else if (cur && (m = l.match(/^ ip address (\S+) (\S+)/))) { cur.ip = m[1]; cur.len = len(m[2]!); }
      else if (/^\S/.test(l)) cur = null;
    }
  }
  return out;
}
const toInt = (ip: string) => ip.split(".").reduce((a, o) => a * 256 + Number(o), 0);
export const inPrefix = (ip: string, prefix: string) => {
  const [p, l] = prefix.split("/"); const size = 2 ** (32 - Number(l));
  return Math.floor(toInt(ip) / size) === Math.floor(toInt(p!) / size);
};
