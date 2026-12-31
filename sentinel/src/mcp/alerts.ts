// Sentinel's alerts for step 10: the recorded day from step 9's samples, parsed by step 9's schemas.
// Lines that the schemas refuse never become alerts here either.
import day from "../../test/samples/recorded-day.jsonl?raw";
import { parseAlert, type Alert } from "../normalise.ts";

export type StoredAlert = Alert & { id: string };

function load(): StoredAlert[] {
	const out: StoredAlert[] = [];
	for (const line of day.split("\n")) {
		if (!line.trim()) continue;
		let value: unknown;
		try {
			value = JSON.parse(line);
		} catch {
			continue;
		}
		const r = parseAlert(value);
		if (r.ok && r.alert.seq !== undefined) out.push({ ...r.alert, id: `A-${r.alert.seq}` });
	}
	// Newest first; ties by id so the order never changes between calls.
	return out.sort((a, b) => b.time.localeCompare(a.time) || b.id.localeCompare(a.id));
}

let cache: StoredAlert[] | undefined;
const all = () => (cache ??= load());

// Only the caller's company, always. No function here takes a company from anything but the verified key.
export const alertsFor = (org: string) => all().filter((a) => a.org === org);
export const alertById = (org: string, id: string) => alertsFor(org).find((a) => a.id === id);

// Takes people and secrets out of a line before it leaves Sentinel.
export function redact(text: string): string {
	return text
		.replace(/\([^)]*synthetic[^)]*\)/gi, "")
		.replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[email]")
		.replace(/\b(password|passwd|pwd|secret|token|api[_-]?key|key)\s*[=:]\s*\S+/gi, "$1=[hidden]")
		.replace(/\b(for|user|by|account)\s+(invalid user\s+)?(?!a user\b)[A-Za-z][\w.-]{1,40}\b(?=\s+from\b)/gi, "$1 a user")
		.replace(/\buser\s*=\s*\S+/gi, "user=[a user]")
		.replace(/\s{2,}/g, " ")
		.trim();
}

export const shortHost = (h: string) => h.toLowerCase().split(".")[0] ?? h;
