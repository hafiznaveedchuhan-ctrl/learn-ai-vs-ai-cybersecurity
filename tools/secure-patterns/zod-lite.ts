// A tiny stand-in for Zod so these examples run with no dependency. In the portal, use the real `zod`:
//   import { z } from "zod";
// The API used here (z.object, z.string, .email, .min, .max, .parse) matches Zod's.
class ZodError extends Error {}
class StringSchema {
	private checks: ((v: string) => void)[] = [];
	email() {
		this.checks.push((v) => {
			if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) throw new ZodError("invalid email");
		});
		return this;
	}
	min(n: number) {
		this.checks.push((v) => {
			if (v.length < n) throw new ZodError(`min ${n}`);
		});
		return this;
	}
	max(n: number) {
		this.checks.push((v) => {
			if (v.length > n) throw new ZodError(`max ${n}`);
		});
		return this;
	}
	parse(v: unknown): string {
		if (typeof v !== "string") throw new ZodError("expected string");
		for (const c of this.checks) c(v);
		return v;
	}
}
class ObjectSchema<S extends Record<string, StringSchema>> {
	private shape: S;
	constructor(shape: S) {
		this.shape = shape;
	}
	parse(v: unknown): Record<string, string> {
		if (typeof v !== "object" || v === null) throw new ZodError("expected object");
		const out: Record<string, string> = {};
		for (const [k, s] of Object.entries(this.shape)) out[k] = s.parse((v as Record<string, unknown>)[k]);
		return out;
	}
}
export const z = {
	string: () => new StringSchema(),
	object: <S extends Record<string, StringSchema>>(shape: S) => new ObjectSchema(shape),
};
export { ZodError };
