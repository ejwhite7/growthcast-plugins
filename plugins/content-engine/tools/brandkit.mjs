#!/usr/bin/env node
// Brand kit: colours, two fonts, a logo and a wordmark, plus the owner's attestation that they may use those exact files.
//   node tools/brandkit.mjs check            validate the project's kit
//   node tools/brandkit.mjs attest --by "Name"   record the owner's attestation (only after the owner says so)
// Kit file: .content-engine/brand/kit.json, with font and logo paths relative to that folder.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import opentypeModule from "./vendor/opentype.mjs";
import { CONFIG_DIR, ENGINE_ROOT, PLUGIN_ROOT, findProject } from "./lib.mjs";

const opentype = opentypeModule.default ?? opentypeModule;
const sha256 = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");
const HEX = /^#[0-9a-f]{6}$/iu;
const COLOR_KEYS = ["paper", "ink", "muted", "accent", "accent2"];
export const STATEMENT = "I own or hold a licence to use these exact logo and font files, and I authorize reproducing, transforming, compositing and cropping them in images generated for this brand's content.";

const GC = "engine/visual-assets/growthcast";
/** GrowthCast's own kit. Hashes come from ASSET-RIGHTS.md and FONT-PROVENANCE.md; any other bytes fail. */
const BUILTIN = {
	growthcast: {
		name: "GrowthCast", wordmark: "GrowthCast", builtin: true,
		colors: { paper: "#f4f1e9", ink: "#242426", muted: "#5d5952", accent: "#ff6b4a", accent2: "#7c5cf6" },
		fonts: { display: `${GC}/fonts/manrope-700.ttf`, semibold: `${GC}/fonts/manrope-600.ttf` },
		logo: `${GC}/logos/growthcast-logo.svg`,
		hashes: {
			[`${GC}/fonts/manrope-700.ttf`]: "b9584e099e0e7f1e1e914c3037aabb9010c50346a3ce8df5eeeeecc0563044d8",
			[`${GC}/fonts/manrope-600.ttf`]: "6bad1a774228464cc88b8b0271555b266f7a3c64a7bedf15e165fdab4f6ac0ce",
			[`${GC}/logos/growthcast-logo.svg`]: "249a969041f9f52087bdfa764320b0b44cd9d71536c5cf0b968138015eaafb9c",
		},
	},
};

const lum = (hex) => {
	const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
export const mix = (from, to, t) => `#${[1, 3, 5].map((i) => Math.round(parseInt(from.slice(i, i + 2), 16) + (parseInt(to.slice(i, i + 2), 16) - parseInt(from.slice(i, i + 2), 16)) * t).toString(16).padStart(2, "0")).join("")}`;

function unsafeSvg(svg) {
	if (/<script\b|<foreignObject\b|\son\w+\s*=|@import|<iframe\b/iu.test(svg)) return "contains script, foreignObject, event handlers or imports";
	if (/(?:href|src)\s*=\s*["'](?!#|data:image\/)[^"']*:|url\(\s*["']?(?!#|data:)[a-z]+:/iu.test(svg)) return "references an external resource";
	if (!/viewBox\s*=/iu.test(svg)) return "has no viewBox";
	return null;
}

/** Returns { kit, errors } where kit has absolute paths. Never throws for a bad kit; callers show the errors. */
export function resolveKit(project) {
	const name = project.config.brandKit ?? (project.config.profile === "growthcast" ? "growthcast" : null);
	const errors = [];
	let def, base, builtin = false;
	if (name && BUILTIN[name]) { def = BUILTIN[name]; base = PLUGIN_ROOT; builtin = true; }
	else {
		const file = join(project.root, CONFIG_DIR, "brand", "kit.json");
		if (!existsSync(file)) return { kit: null, errors: [`No brand kit. Create ${CONFIG_DIR}/brand/kit.json (see README, "Brand kit") or set "brandKit": "growthcast".`] };
		try { def = JSON.parse(readFileSync(file, "utf8")); } catch (e) { return { kit: null, errors: [`${file}: ${e.message}`] }; }
		base = dirname(file);
	}
	for (const k of COLOR_KEYS) if (!HEX.test(def.colors?.[k] ?? "")) errors.push(`colors.${k} must be a #rrggbb colour`);
	if (typeof def.wordmark !== "string" || !def.wordmark || def.wordmark.length > 24) errors.push("wordmark must be 1 to 24 characters");
	const files = { display: def.fonts?.display, semibold: def.fonts?.semibold, logo: def.logo };
	const abs = {};
	for (const [role, rel] of Object.entries(files)) {
		if (typeof rel !== "string") { errors.push(`${role === "logo" ? "logo" : `fonts.${role}`} path is required`); continue; }
		const p = resolve(base, rel);
		if (!existsSync(p) || !statSync(p).isFile()) { errors.push(`${rel} does not exist`); continue; }
		abs[role] = { rel, path: p, sha256: sha256(p) };
	}
	if (!errors.length) {
		if (contrast(def.colors.ink, def.colors.paper) < 4.5) errors.push("ink on paper needs contrast of at least 4.5:1");
		if (contrast(def.colors.muted, def.colors.paper) < 4.5) errors.push("muted on paper needs contrast of at least 4.5:1");
		for (const role of ["display", "semibold"]) {
			const f = abs[role];
			if (!/\.(ttf|otf)$/iu.test(f.rel)) errors.push(`${f.rel} must be a .ttf or .otf file`);
			else if (statSync(f.path).size > 3_000_000) errors.push(`${f.rel} is over 3 MB`);
			else try { const b = readFileSync(f.path); opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); } catch { errors.push(`${f.rel} is not a readable font`); }
		}
		const svg = abs.logo && /\.svg$/iu.test(abs.logo.rel) ? readFileSync(abs.logo.path, "utf8") : null;
		if (!svg) errors.push("logo must be an .svg file");
		else if (svg.length > 400_000) errors.push("logo SVG is over 400 KB");
		else { const bad = unsafeSvg(svg); if (bad) errors.push(`logo SVG ${bad}`); }
		// Rights: the built-in kit is pinned to its documented hashes; any other kit needs the owner's attestation of these exact bytes.
		if (builtin) { for (const [rel, want] of Object.entries(def.hashes)) { const f = Object.values(abs).find((x) => x.rel === rel); if (!f || f.sha256 !== want) errors.push(`${rel} does not match its recorded rights hash`); } }
		else {
			const r = def.rights;
			if (!r?.attested_by || !r?.attested_at || !r?.statement) errors.push("rights attestation is missing; the owner must confirm they may use these files (brandkit.mjs attest)");
			else for (const f of Object.values(abs)) if (r.files?.[f.rel] !== f.sha256) errors.push(`${f.rel} changed since the attestation; the owner must attest again`);
		}
	}
	if (errors.length) return { kit: null, errors };
	return { errors, kit: { name: def.name ?? name, wordmark: def.wordmark, colors: def.colors, fonts: { display: abs.display.path, semibold: abs.semibold.path }, logo: abs.logo.path, hashes: Object.fromEntries(Object.values(abs).map((f) => [f.rel, f.sha256])), builtin } };
}

export function attest(project, by) {
	const file = join(project.root, CONFIG_DIR, "brand", "kit.json");
	if (!existsSync(file)) throw new Error(`${file} does not exist`);
	const def = JSON.parse(readFileSync(file, "utf8"));
	const base = dirname(file);
	const files = {};
	for (const rel of [def.fonts?.display, def.fonts?.semibold, def.logo]) { if (!rel || !existsSync(resolve(base, rel))) throw new Error(`${rel} does not exist`); files[rel] = sha256(resolve(base, rel)); }
	def.rights = { attested_by: by, attested_at: new Date().toISOString(), statement: STATEMENT, files };
	writeFileSync(file, `${JSON.stringify(def, null, "\t")}\n`);
	return def.rights;
}

if (import.meta.url === `file://${process.argv[1]}`) {
	try {
		const [cmd, ...rest] = process.argv.slice(2);
		const project = findProject(process.cwd()) ?? (() => { throw new Error("No .content-engine/config.json found; run ce.mjs init first."); })();
		if (cmd === "check") {
			const { kit, errors } = resolveKit(project);
			if (errors.length) { console.error(`Brand kit problems:\n- ${errors.join("\n- ")}`); process.exitCode = 1; }
			else console.log(`Brand kit "${kit.name}" is valid${kit.builtin ? " (built in)" : ""}. ${Object.keys(kit.hashes).length} files hash-checked.`);
		} else if (cmd === "attest") {
			const i = rest.indexOf("--by"); const by = i >= 0 ? rest[i + 1] : null;
			if (!by) throw new Error("attest needs --by \"Owner Name\"");
			attest(project, by);
			console.log(`Recorded ${by}'s attestation for the current logo and font files. Changing any of them voids it.`);
		} else throw new Error("usage: brandkit.mjs <check|attest>");
	} catch (error) { console.error(error.message); process.exitCode = 1; }
}
