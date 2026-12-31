// Architecture check (step 11): src/tenant.ts is the ONLY file in src/ that may import a database driver.
// Every other file reaches Neon through withTenant(), which sets the company for one transaction.
// Run: npm run check:architecture  (exits 1 and lists the files if the rule is broken)
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const SRC = join(ROOT, "src");
const ALLOWED = new Set(["src/tenant.ts"]);
// Postgres drivers and clients a Worker could use to reach Neon.
const DRIVERS = ["postgres", "pg", "pg-pool", "@neondatabase/serverless", "@vercel/postgres", "kysely", "drizzle-orm", "@prisma/client"];
const IMPORT = /(?:import|export)\s[^'"]*?from\s*["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\)|require\s*\(\s*["']([^"']+)["']\s*\)|import\s*["']([^"']+)["']/g;

function files(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const p = join(dir, name);
		return statSync(p).isDirectory() ? files(p) : /\.(ts|mts|js|mjs)$/.test(name) ? [p] : [];
	});
}

const isDriver = (spec: string) => DRIVERS.some((d) => spec === d || spec.startsWith(`${d}/`));
const broken: string[] = [];
let checked = 0;
for (const file of files(SRC)) {
	const rel = relative(ROOT, file);
	checked++;
	for (const m of readFileSync(file, "utf8").matchAll(IMPORT)) {
		const spec = m[1] ?? m[2] ?? m[3] ?? m[4] ?? "";
		if (isDriver(spec) && !ALLOWED.has(rel)) broken.push(`${rel} imports "${spec}"`);
	}
}

if (broken.length) {
	console.error(`Architecture check FAILED: only src/tenant.ts may import a database driver.\n${broken.map((b) => `  - ${b}`).join("\n")}`);
	process.exit(1);
}
console.log(`Architecture check passed: ${checked} files in src/, only src/tenant.ts imports a database driver.`);
