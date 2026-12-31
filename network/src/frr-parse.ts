// Reads a saved FRRouting configuration (lab/configs/<router>/frr.conf) into plain data. Used once, by seed.ts, to
// import today's hand-written network into NetBox (a "brownfield import"), and by compare.ts to compare configs.
export interface OspfIf { area: string; network?: string; cost?: number; hello?: number; dead?: number; active?: boolean }
export interface Vrrp { group: number; version: number; priority: number; advert: number; vip: string }
export interface FrrInterface { name: string; description?: string; notes: string[]; address?: string; ospf?: OspfIf; vrrp?: Vrrp }
export interface StaticRoute { prefix: string; nextHop: string; distance?: number; notes: string[] }
export interface FrrConfig {
  hostname: string;
  header: string[];   // the comment lines above "frr defaults", without the line(s) that name the file
  interfaces: FrrInterface[];
  ospf?: { routerId: string; redistributeStatic: boolean; defaultOriginate: boolean };
  statics: StaticRoute[];
}

export function parseFrr(text: string): FrrConfig {
  const cfg: FrrConfig = { hostname: "", header: [], interfaces: [], statics: [] };
  let top = true;
  let cur: FrrInterface | null = null;
  let inOspf = false;
  let pending: string[] = [];   // comment lines just before a top-level statement
  for (const raw of text.split("\n")) {
    const line = raw.replace(/\s+$/, "");
    if (/^\S/.test(line)) { cur = null; inOspf = false; }
    if (top && line.startsWith("! ")) { cfg.header.push(line.slice(2)); continue; }
    if (line.startsWith("frr defaults")) { top = false; cfg.header = cfg.header.slice(cfg.header[0]?.includes("generated from NetBox") ? 2 : 1); }
    if (line.startsWith("!")) { if (!line.startsWith("! ")) pending = []; else pending.push(line.slice(2)); continue; }
    if (line.startsWith("hostname ")) cfg.hostname = line.slice(9);
    else if (line.startsWith("interface ")) { cur = { name: line.slice(10), notes: [] }; cfg.interfaces.push(cur); }
    else if (line === "router ospf") { inOspf = true; cfg.ospf = { routerId: "", redistributeStatic: false, defaultOriginate: false }; }
    else if (line.startsWith("ip route ")) {
      const [, , prefix, nextHop, distance] = line.split(/\s+/);
      cfg.statics.push({ prefix: prefix!, nextHop: nextHop!, distance: distance ? Number(distance) : undefined, notes: pending });
      pending = [];
      continue;
    } else if (cur && line.startsWith(" ")) {
      const l = line.trim();
      let m: RegExpMatchArray | null;
      if (l.startsWith("! ")) cur.notes.push(l.slice(2));
      else if (l.startsWith("description ")) cur.description = l.slice(12);
      else if ((m = l.match(/^ip address (\S+)$/))) cur.address = m[1];
      else if ((m = l.match(/^ip ospf area (\S+)$/))) cur.ospf = { ...cur.ospf, area: m[1]! };
      else if ((m = l.match(/^ip ospf network (\S+)$/))) cur.ospf!.network = m[1];
      else if ((m = l.match(/^ip ospf cost (\d+)$/))) cur.ospf!.cost = Number(m[1]);
      else if ((m = l.match(/^ip ospf hello-interval (\d+)$/))) cur.ospf!.hello = Number(m[1]);
      else if ((m = l.match(/^ip ospf dead-interval (\d+)$/))) cur.ospf!.dead = Number(m[1]);
      else if (l === "no ip ospf passive") cur.ospf!.active = true;
      else if ((m = l.match(/^vrrp (\d+) version (\d+)$/))) cur.vrrp = { group: Number(m[1]), version: Number(m[2]), priority: 100, advert: 100, vip: "" };
      else if ((m = l.match(/^vrrp \d+ priority (\d+)$/))) cur.vrrp!.priority = Number(m[1]);
      else if ((m = l.match(/^vrrp \d+ advertisement-interval (\d+)$/))) cur.vrrp!.advert = Number(m[1]);
      else if ((m = l.match(/^vrrp \d+ ip (\S+)$/))) cur.vrrp!.vip = m[1]!;
      else throw new Error(`${cfg.hostname} interface ${cur.name}: unknown line "${l}"`);
    } else if (inOspf && line.startsWith(" ")) {
      const l = line.trim();
      if (l.startsWith("ospf router-id ")) cfg.ospf!.routerId = l.slice(15);
      else if (l === "redistribute static metric 1 metric-type 1") cfg.ospf!.redistributeStatic = true;
      else if (l === "default-information originate metric 20 metric-type 2") cfg.ospf!.defaultOriginate = true;
      else if (l !== "passive-interface default" && l !== "!") throw new Error(`${cfg.hostname} router ospf: unknown line "${l}"`);
    }
    if (/^\S/.test(line)) pending = [];
  }
  return cfg;
}

/** Statements only: drops comments, blank lines and "!" separators, so two configs compare by what they configure. */
export function statements(text: string): string[] {
  return text.split("\n").map((l) => l.replace(/\s+$/, "")).filter((l) => l.trim() !== "" && !l.trim().startsWith("!"));
}

/** Splits statements into blocks keyed by their first line (interface X, router ospf, ...), in their own order. */
export function blocks(text: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  let key = "";
  for (const l of statements(text)) {
    if (/^\S/.test(l)) { key = l.startsWith("ip route ") || !/^(interface|router|line) /.test(l) && l !== "router ospf" ? `top: ${l}` : l; out.set(key, []); }
    else out.get(key)!.push(l.trim());
  }
  return out;
}
