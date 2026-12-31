// A small synthetic asset list (no real hosts). Each row belongs to one company. Owners are teams, never people.
export type Asset = {
	org: string;
	hostname: string;
	address: string;
	role: string;
	zone: string;
	criticality: "low" | "medium" | "high" | "critical";
	ownerTeam: string;
};

export const ASSETS: readonly Asset[] = [
	{ org: "valmora", hostname: "hq-rtr", address: "10.66.0.1", role: "HQ core router and firewall", zone: "network", criticality: "critical", ownerTeam: "Network" },
	{ org: "valmora", hostname: "dc1", address: "10.66.10.10", role: "Domain controller (sign-in for staff)", zone: "servers", criticality: "critical", ownerTeam: "IT Operations" },
	{ org: "valmora", hostname: "juice", address: "10.66.10.11", role: "Internal web app (test shop)", zone: "servers", criticality: "medium", ownerTeam: "Applications" },
	{ org: "valmora", hostname: "mail", address: "10.66.10.20", role: "Mail server", zone: "servers", criticality: "high", ownerTeam: "IT Operations" },
	{ org: "valmora", hostname: "web", address: "10.66.10.25", role: "Public website", zone: "servers", criticality: "high", ownerTeam: "Applications" },
	{ org: "valmora", hostname: "files", address: "10.66.10.30", role: "File server", zone: "servers", criticality: "high", ownerTeam: "IT Operations" },
	{ org: "valmora", hostname: "hq-staff1", address: "10.66.20.24", role: "Staff desktop", zone: "staff", criticality: "low", ownerTeam: "Service Desk" },
	{ org: "northwind-test", hostname: "nw-rtr", address: "10.68.10.1", role: "Router", zone: "network", criticality: "critical", ownerTeam: "Network" },
	{ org: "northwind-test", hostname: "nw-web", address: "10.68.10.20", role: "Website", zone: "servers", criticality: "high", ownerTeam: "Applications" },
];

// "mail.valmora.lab" and "mail" are the same asset.
const short = (h: string) => h.toLowerCase().split(".")[0] ?? "";

export function findAsset(org: string, hostnameOrAddress: string): Asset | undefined {
	const q = hostnameOrAddress.trim().toLowerCase();
	return ASSETS.find((a) => a.org === org && (a.address === q || a.hostname === short(q)));
}
