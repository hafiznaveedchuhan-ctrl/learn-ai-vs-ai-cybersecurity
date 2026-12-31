// Valmora's zone policy as data: which zone may start what, toward where. It is stored in NetBox as the config
// context "valmora-zone-policy" (seed.ts puts it there), and generate.ts turns it into each router's IOS access
// lists. It is the step-6 policy (lab/configs/*/nftables.nft, ios/acls.txt); each rule keeps its id (S1, G1, ...).
import { z } from "zod";

// An address is "any", "host:A.B.C.D", "net:A.B.C.D/N", "zone:<site>/<zone>" (that zone's prefix in NetBox),
// "group:<NAME>", or, in a branch's list, "branch:staff" (this branch's staff prefix), "branch:gateway" (the
// branch router's own LAN address) and "branch:others" (every other branch's /24, one line each).
const Addr = z.string().regex(/^(any|host:[\d.]+|net:[\d.]+\/\d+|zone:[\w-]+\/[\w-]+|group:[A-Z-]+|branch:(staff|others|gateway))$/);
export const Rule = z.object({
  id: z.string().optional(),
  remark: z.string().optional(),
  action: z.enum(["permit", "deny"]),
  proto: z.enum(["ip", "tcp", "udp", "icmp", "ospf"]),
  src: Addr,
  srcPort: z.string().optional(),
  dst: Addr,
  dstPort: z.string().optional(),
  icmp: z.enum(["echo", "echo-reply"]).optional(),
  established: z.boolean().optional(),
  log: z.boolean().optional(),
});
export const Policy = z.object({
  groups: z.record(z.string(), z.object({ description: z.string(), members: z.array(z.string()) })),
  acls: z.record(z.string(), z.array(Rule)),
  // Which list goes on which interface: by the zone of the interface's address, or "tunnel" for the WAN tunnels.
  // "hq" applies to hq-rtr; "branch" to every branch router ({n} is the branch number).
  bindings: z.object({
    hq: z.record(z.string(), z.object({ in: z.string().optional(), out: z.string().optional() })),
    branch: z.record(z.string(), z.object({ in: z.string().optional(), out: z.string().optional() })),
  }),
  vtyAdmin: z.string(),
});
export type Policy = z.infer<typeof Policy>;
export type Rule = z.infer<typeof Rule>;

const p = (r: Omit<Rule, "action">): Rule => ({ action: "permit", ...r });
const d = (r: Omit<Rule, "action">): Rule => ({ action: "deny", log: true, ...r });
const staffRules: Rule[] = [
  p({ id: "S1", remark: "S1 staff to the web server (banking app), HTTP and HTTPS only", proto: "tcp", src: "group:STAFF", dst: "host:10.66.0.42", dstPort: "www" }),
  p({ id: "S1", proto: "tcp", src: "group:STAFF", dst: "host:10.66.0.42", dstPort: "443" }),
  p({ id: "S2", remark: "S2 staff to the file server, SMB only", proto: "tcp", src: "group:STAFF", dst: "host:10.66.0.41", dstPort: "445" }),
  p({ id: "S4", remark: "S4 staff desktops may ping each other across sites", proto: "icmp", src: "group:STAFF", dst: "group:STAFF", icmp: "echo" }),
  p({ id: "R0", remark: "R0 DNS and NTP to hq-rtr", proto: "udp", src: "group:STAFF", dst: "host:10.66.0.33", dstPort: "domain" }),
  p({ id: "R0", proto: "tcp", src: "group:STAFF", dst: "host:10.66.0.33", dstPort: "domain" }),
  p({ id: "R0", proto: "udp", src: "group:STAFF", dst: "host:10.66.0.33", dstPort: "ntp" }),
  d({ id: "D1", remark: "D1 nothing else inside Valmora", proto: "ip", src: "any", dst: "net:10.66.0.0/16" }),
  p({ id: "S3", remark: "S3 staff to the internet, web only", proto: "tcp", src: "group:STAFF", dst: "any", dstPort: "www" }),
  p({ id: "S3", proto: "tcp", src: "group:STAFF", dst: "any", dstPort: "443" }),
];

export const valmoraPolicy: Policy = {
  groups: {
    STAFF: { description: "HQ and branch staff subnets (every site with a router)", members: ["zone:*/staff"] },
    DEVICES: { description: "routers and switches, which send syslog and answer SNMP",
      members: ["routers:staff-address", "host:10.66.0.162", "host:10.66.0.163", "net:10.66.250.0/24", "net:10.66.251.0/24"] },
  },
  acls: {
    "STAFF-IN": [...staffRules, d({ id: "D1", remark: "D1 explicit deny, logged", proto: "ip", src: "any", dst: "any" })],
    "ATM-IN": [
      p({ id: "T1", remark: "T1 ATMs reach only the ATM controller, on its one port", proto: "tcp", src: "zone:hq/atm", dst: "host:10.66.0.45", dstPort: "8443" }),
      p({ proto: "udp", src: "zone:hq/atm", dst: "host:10.66.0.33", dstPort: "ntp" }),
      d({ proto: "ip", src: "any", dst: "any" }),
    ],
    "GUEST-IN": [
      p({ remark: "DHCP (to the router only: broadcast, then its own address) and DNS from the router, nothing else inside", proto: "udp", src: "any", srcPort: "bootpc", dst: "host:255.255.255.255", dstPort: "bootps" }),
      p({ proto: "udp", src: "any", srcPort: "bootpc", dst: "host:10.66.0.97", dstPort: "bootps" }),
      p({ proto: "udp", src: "zone:hq/guest", dst: "host:10.66.0.33", dstPort: "domain" }),
      d({ id: "G1", remark: "G1 guests: nothing inside Valmora, in any zone, at any port", proto: "ip", src: "any", dst: "net:10.66.0.0/16" }),
      p({ id: "G1", remark: "G1 guests to the internet", proto: "ip", src: "zone:hq/guest", dst: "any" }),
      d({ proto: "ip", src: "any", dst: "any" }),
    ],
    "VOICE-IN": [
      p({ remark: "voice has no path out of its VLAN yet: DHCP to the router, DNS and NTP", proto: "udp", src: "any", srcPort: "bootpc", dst: "host:255.255.255.255", dstPort: "bootps" }),
      p({ proto: "udp", src: "any", srcPort: "bootpc", dst: "host:10.66.0.129", dstPort: "bootps" }),
      p({ proto: "udp", src: "zone:hq/voice", dst: "host:10.66.0.33", dstPort: "domain" }),
      p({ proto: "udp", src: "zone:hq/voice", dst: "host:10.66.0.33", dstPort: "ntp" }),
      d({ proto: "ip", src: "any", dst: "any" }),
    ],
    "MGMT-IN": [
      p({ id: "A1", remark: "A1 A2 A3 the admin desktop manages everything", proto: "tcp", src: "host:10.66.0.170", dst: "any", dstPort: "22" }),
      p({ id: "A2", proto: "udp", src: "host:10.66.0.170", dst: "any", dstPort: "snmp" }),
      p({ id: "A3", proto: "icmp", src: "host:10.66.0.170", dst: "any", icmp: "echo" }),
      d({ remark: "the switches and the radius server answer, they don't start sessions out", proto: "ip", src: "any", dst: "any" }),
    ],
    "SERVERS-IN": [
      p({ remark: "servers only answer (established); they never start a connection out", proto: "tcp", src: "zone:hq/servers", dst: "any", established: true }),
      d({ proto: "ip", src: "any", dst: "any" }),
    ],
    "TO-MGMT": [
      p({ id: "R1", remark: "R1 devices' syslog to the collector", proto: "udp", src: "group:DEVICES", dst: "host:10.66.0.171", dstPort: "syslog" }),
      p({ remark: "answers to the admin desktop's own sessions", proto: "tcp", src: "any", dst: "zone:hq/mgmt", established: true }),
      p({ proto: "udp", src: "any", srcPort: "snmp", dst: "host:10.66.0.170" }),
      p({ proto: "icmp", src: "any", dst: "host:10.66.0.170", icmp: "echo-reply" }),
      d({ proto: "ip", src: "any", dst: "any" }),
    ],
    // Traffic from the branches enters HQ through the tunnels: OSPF, the branch routers' own services, then the
    // same staff rules as at HQ (nftables matches staff by source address on any interface).
    "WAN-IN": [
      p({ remark: "OSPF from the routers' tunnel addresses only (a desktop must not talk OSPF to hq-rtr)", proto: "ospf", src: "net:10.66.251.0/24", dst: "any" }),
      p({ id: "R1", remark: "branch routers: DHCP relay, NTP, syslog, and answers to the admin desktop", proto: "udp", src: "group:DEVICES", dst: "host:10.66.0.33", dstPort: "bootps" }),
      p({ proto: "udp", src: "group:DEVICES", dst: "host:10.66.0.33", dstPort: "ntp" }),
      p({ id: "R1", proto: "udp", src: "group:DEVICES", dst: "host:10.66.0.171", dstPort: "syslog" }),
      p({ proto: "udp", src: "group:DEVICES", srcPort: "snmp", dst: "host:10.66.0.170" }),
      p({ remark: "answers to the admin desktop (SSH, ping) from the branches", proto: "tcp", src: "any", dst: "host:10.66.0.170", established: true }),
      p({ proto: "icmp", src: "any", dst: "host:10.66.0.170", icmp: "echo-reply" }),
      ...staffRules,
      d({ id: "D1", remark: "D1 explicit deny, logged", proto: "ip", src: "any", dst: "any" }),
    ],
    "BR{n}-LAN-IN": [
      p({ remark: "DHCP to the relay (Discover comes from 0.0.0.0, so it goes first)", proto: "udp", src: "any", srcPort: "bootpc", dst: "host:255.255.255.255", dstPort: "bootps" }),
      p({ proto: "udp", src: "any", srcPort: "bootpc", dst: "branch:gateway", dstPort: "bootps" }),
      p({ id: "B4", remark: "B4 staff may ping other branches", proto: "icmp", src: "branch:staff", dst: "net:10.66.0.0/16", icmp: "echo" }),
      d({ id: "B5", remark: "B5 no direct branch-to-branch traffic", proto: "ip", src: "branch:staff", dst: "branch:others" }),
      p({ id: "B6", remark: "B6 the rest goes on to HQ, where the zone rules decide", proto: "ip", src: "branch:staff", dst: "any" }),
      d({ id: "B3", remark: "B3 anything not from this branch's staff subnet is spoofed", proto: "ip", src: "any", dst: "any" }),
    ],
  },
  bindings: {
    hq: { staff: { in: "STAFF-IN" }, servers: { in: "SERVERS-IN" }, atm: { in: "ATM-IN" }, guest: { in: "GUEST-IN" },
      voice: { in: "VOICE-IN" }, mgmt: { in: "MGMT-IN", out: "TO-MGMT" }, tunnel: { in: "WAN-IN" } },
    branch: { staff: { in: "BR{n}-LAN-IN" } },
  },
  vtyAdmin: "10.66.0.170",
};
