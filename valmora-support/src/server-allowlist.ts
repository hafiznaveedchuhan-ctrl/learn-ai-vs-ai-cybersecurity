// MCP server allow-list. A look-alike server can carry the same name and tools but a different URL/identity.
// The client only connects to servers on an allow-list, matched by URL AND a pinned identity (e.g. a TLS cert
// fingerprint or signing key id), so a same-name impostor at another URL is refused.
export interface ServerId { url: string; identity: string }

export class ServerAllowList {
  private allowed: ServerId[] = [];
  allow(s: ServerId): void { this.allowed.push({ url: s.url.replace(/\/+$/, ""), identity: s.identity }); }
  check(s: ServerId): { ok: true } | { ok: false; error: string } {
    const url = s.url.replace(/\/+$/, "");
    const byUrl = this.allowed.find((a) => a.url === url);
    if (!byUrl) return { ok: false, error: `server URL not on allow-list: ${url}` };
    if (byUrl.identity !== s.identity) return { ok: false, error: `server identity mismatch for ${url} (possible look-alike)` };
    return { ok: true };
  }
}
