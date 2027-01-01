// OWASP A03/A07 Cross-site scripting. The fix is to encode on output so the browser renders user text as text,
// plus a Content-Security-Policy so an injected inline script won't run even if something slips through. Filtering
// the word "script" on input fails: there are endless ways to write a payload (onerror=, <svg>, entities, case).
const MAP: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

// FIXED: HTML-encode before putting user text in a page.
export function encodeHtml(s: string): string {
	return s.replace(/[&<>"']/g, (c) => MAP[c]!);
}

// BROKEN (do not ship): tries to block XSS by removing the word "script"; onerror= and <svg> sail past.
export function sanitiseBroken(s: string): string {
	return s.replace(/script/gi, "");
}

// A strict Content-Security-Policy: no inline script runs, scripts come only from the site itself.
export const CONTENT_SECURITY_POLICY = "default-src 'self'; script-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'";

export function securityHeaders(): Record<string, string> {
	return {
		"Content-Security-Policy": CONTENT_SECURITY_POLICY,
		"X-Content-Type-Options": "nosniff",
		"Referrer-Policy": "no-referrer",
	};
}
