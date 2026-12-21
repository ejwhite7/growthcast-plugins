#!/usr/bin/env node
// Rebuilds engine/ and tools/engine.mjs from a content-engine checkout at a pinned commit.
//   node scripts/build-engine.mjs --src ~/Code/content-engine [--ref HEAD]
// The checkout is exported with `git archive` (uncommitted work is never bundled), transformed so any
// profile id is accepted instead of the three built-in brands, and bundled with esbuild.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const arg = (name, fallback) => {
	const i = process.argv.indexOf(`--${name}`);
	return i > 0 ? process.argv[i + 1] : fallback;
};
const src = resolve(arg("src", process.env.CONTENT_ENGINE_SRC ?? ""));
const ref = arg("ref", "HEAD");
const plugin = resolve(import.meta.dirname, "..");
if (!existsSync(join(src, ".git"))) throw new Error("--src must be a content-engine git checkout");

const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
const commit = run("git", ["rev-parse", ref], src).trim();
const work = mkdtempSync(join(tmpdir(), "ce-build-"));
try {
	run("sh", ["-c", `git archive ${commit} | tar -x -C "${work}"`], src);
	symlinkSync(join(src, "node_modules"), join(work, "node_modules"));

	const edit = (file, fn) => {
		const path = join(work, file);
		const before = readFileSync(path, "utf8");
		const after = fn(before);
		if (after === before) throw new Error(`transform changed nothing in ${file}`);
		writeFileSync(path, after);
	};
	// 1. Any profile id, not three brands.
	edit("src/contracts.ts", (s) => s.replace(/export type BrandId =[^;]+;/u, "export type BrandId = string;"));
	edit("src/config.ts", (s) =>
		s
			.replace(/const profileIds = \[[^\]]*\] as const;/u, 'const profileIds = (await readdir(path.join(root, "profiles"))).filter((f) => f.endsWith(".yaml")).map((f) => f.slice(0, -5)).sort();')
			.replace('import { readFile } from "node:fs/promises";', 'import { readFile, readdir } from "node:fs/promises";'),
	);
	edit("src/briefing-seed.ts", (s) =>
		s
			.replace(/const brands = new Set\(\[[^\]]*\]\);/u, "const brands = { has: (v: string) => /^[a-z0-9][a-z0-9-]*$/u.test(v) };"),
	);
	const idSchema = '{"type":"string","pattern":"^[a-z0-9][a-z0-9-]*$"}';
	for (const f of readdirSync(join(work, "schemas"))) {
		const path = join(work, "schemas", f);
		const before = readFileSync(path, "utf8");
		const after = before.replace(/\{\s*"enum"\s*:\s*\[\s*"media-mix-model"[^\]]*\]\s*\}/gu, idSchema);
		if (after !== before) writeFileSync(path, after);
	}

	// esbuild strips types, so widening BrandId needs no tsc pass; the engine's own tests cover the original types.
	const out = join(plugin, "tools", "engine.mjs");
	run(
		"npx",
		["--no-install", "esbuild", "src/index.ts", "--bundle", "--platform=node", "--format=esm", "--target=node22", `--outfile=${out}`,
			'--banner:js=import{createRequire as __cr}from"node:module";const require=__cr(import.meta.url);'],
		work,
	);

	rmSync(join(plugin, "engine"), { recursive: true, force: true });
	mkdirSync(join(plugin, "engine/profiles"), { recursive: true });
	for (const d of ["schemas", "policies"]) cpSync(join(work, d), join(plugin, "engine", d), { recursive: true });
	cpSync(join(work, "profiles/growthcast.yaml"), join(plugin, "engine/profiles/growthcast.yaml"));
	cpSync(join(work, "visual-assets/growthcast"), join(plugin, "engine/visual-assets/growthcast"), { recursive: true });

	const sha = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");
	writeFileSync(
		join(plugin, "engine.lock.json"),
		`${JSON.stringify({ source: "content-engine", commit, bundleSha256: sha(out), transforms: ["open-profile-ids"], builtAt: new Date().toISOString() }, null, "\t")}\n`,
	);
	console.log(`engine ${commit.slice(0, 12)} -> tools/engine.mjs (${sha(out).slice(0, 12)})`);
} finally {
	rmSync(work, { recursive: true, force: true });
}
