// IPv4 subnet arithmetic: parse "a.b.c.d/len", work out the network, broadcast, host range and size,
// and check whether a list of subnets can be summarised into one route.

export interface SubnetInfo {
  network: string;
  broadcast: string;
  firstHost: string;
  lastHost: string;
  usableHosts: number;
  prefix: number;
  mask: string;
}

/** "10.66.17.70" -> 32-bit unsigned number. Throws on anything that isn't four octets 0-255. */
export function toInt(ip: string): number {
  const parts = ip.trim().split(".");
  if (parts.length !== 4) throw new Error(`not an IPv4 address: ${ip}`);
  let n = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) throw new Error(`not an IPv4 address: ${ip}`);
    const o = Number(p);
    if (o > 255) throw new Error(`octet out of range in ${ip}`);
    n = n * 256 + o;
  }
  return n >>> 0;
}

export function toIp(n: number): string {
  return [24, 16, 8, 0].map((s) => (n >>> s) & 255).join(".");
}

export function maskOf(prefix: number): number {
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) throw new Error(`bad prefix length: ${prefix}`);
  return prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
}

export function parseCidr(cidr: string): { addr: number; prefix: number } {
  const [ip, len, extra] = cidr.trim().split("/");
  if (ip === undefined || len === undefined || extra !== undefined || !/^\d{1,2}$/.test(len)) {
    throw new Error(`not CIDR notation: ${cidr}`);
  }
  const prefix = Number(len);
  maskOf(prefix);
  return { addr: toInt(ip), prefix };
}

/** Everything about the subnet an address with a prefix sits in. */
export function subnetInfo(cidr: string): SubnetInfo {
  const { addr, prefix } = parseCidr(cidr);
  const mask = maskOf(prefix);
  const network = (addr & mask) >>> 0;
  const broadcast = (network | (~mask >>> 0)) >>> 0;
  const size = 2 ** (32 - prefix);
  // /31 (RFC 3021, point-to-point) and /32 (one host) have no network or broadcast to give up.
  const usableHosts = prefix >= 31 ? size : size - 2;
  const firstHost = prefix >= 31 ? network : network + 1;
  const lastHost = prefix >= 31 ? broadcast : broadcast - 1;
  return {
    network: toIp(network),
    broadcast: toIp(broadcast),
    firstHost: toIp(firstHost),
    lastHost: toIp(lastHost),
    usableHosts,
    prefix,
    mask: toIp(mask),
  };
}

/** The smallest prefix length whose subnet holds n hosts (with a network and broadcast address). */
export function prefixForHosts(n: number): number {
  if (!Number.isInteger(n) || n < 1) throw new Error(`need a positive number of hosts: ${n}`);
  for (let p = 30; p >= 0; p--) if (2 ** (32 - p) - 2 >= n) return p;
  throw new Error(`no IPv4 subnet holds ${n} hosts`);
}

/** True when two subnets share any address. */
export function overlaps(a: string, b: string): boolean {
  const x = subnetInfo(a), y = subnetInfo(b);
  return toInt(x.network) <= toInt(y.broadcast) && toInt(y.network) <= toInt(x.broadcast);
}

/**
 * The single route that covers exactly these subnets, or null when there is none:
 * the subnets must not overlap and must fill their common supernet with no gaps.
 */
export function summarise(subnets: string[]): string | null {
  if (subnets.length === 0) return null;
  const ranges = subnets.map((s) => {
    const i = subnetInfo(s);
    return { lo: toInt(i.network), hi: toInt(i.broadcast) };
  }).sort((a, b) => a.lo - b.lo);
  for (let i = 1; i < ranges.length; i++) {
    if (ranges[i]!.lo <= ranges[i - 1]!.hi) return null; // overlap
    if (ranges[i]!.lo !== ranges[i - 1]!.hi + 1) return null; // gap
  }
  const lo = ranges[0]!.lo, hi = ranges[ranges.length - 1]!.hi;
  const size = hi - lo + 1;
  const prefix = 32 - Math.log2(size);
  if (!Number.isInteger(prefix)) return null;
  if ((lo & maskOf(prefix)) >>> 0 !== lo) return null; // not aligned on its own boundary
  return `${toIp(lo)}/${prefix}`;
}

/** True when the list can be replaced by one route that covers it exactly. */
export function canSummarise(subnets: string[]): boolean {
  return summarise(subnets) !== null;
}

/** The smallest single prefix that contains every subnet (it may also cover space they don't use). */
export function covering(subnets: string[]): string {
  if (subnets.length === 0) throw new Error("no subnets");
  const nets = subnets.map((s) => subnetInfo(s));
  let lo = Math.min(...nets.map((n) => toInt(n.network)));
  const hi = Math.max(...nets.map((n) => toInt(n.broadcast)));
  for (let p = 32; p >= 0; p--) {
    const m = maskOf(p);
    const net = (lo & m) >>> 0;
    if ((net | (~m >>> 0)) >>> 0 >= hi) return `${toIp(net)}/${p}`;
  }
  return "0.0.0.0/0";
}
