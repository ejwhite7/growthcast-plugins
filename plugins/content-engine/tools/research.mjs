#!/usr/bin/env node
// Research for a new post. Writes under .content-engine/research/.
//   keywords <seed> [--limit 50] [--location 2840] [--language en]   DataForSEO suggestions (costs money; prints the cost)
//   gsc-import <file>                                               normalize Search Console rows fetched through Composio
//   plan --keyword K [--headline H] [--secondary a,b,c]             merge everything into one research file
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CONFIG_DIR, findProject } from "./lib.mjs";
import { keywordSuggestions } from "./dataforseo.mjs";

export const slugify = (s) => s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/gu, "").slice(0, 80);
const tokens = (s) => new Set(s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((t) => t.length > 2 && !["the", "and", "for", "with", "how", "what", "are", "you", "your"].includes(t)));
const overlap = (a, b) => { const A = tokens(a), B = tokens(b); return A.size ? [...A].filter((t) => B.has(t)).length / A.size : 0; };

/** Accepts the Composio response, {data:{rows}}, {rows}, or a bare array, with keys[] positional to the dimensions requested. */
export function normalizeGsc(raw, dimension) {
	const rows = Array.isArray(raw) ? raw : raw?.data?.rows ?? raw?.response?.data?.rows ?? raw?.data?.response_data?.rows ?? raw?.rows ?? [];
	return rows.map((r) => ({ [dimension]: r.keys?.[0] ?? r[dimension], clicks: r.clicks ?? 0, impressions: r.impressions ?? 0, ctr: r.ctr ?? 0, position: Math.round((r.position ?? 0) * 10) / 10 })).filter((r) => r[dimension]);
}

export function buildPlan({ keyword, headline, secondary = [] }, { keywords, gsc, pages }) {
	const warnings = []; const issues = [];
	if (headline) {
		if ([...headline].length > 60) issues.push(`headline is ${[...headline].length} characters; the limit is 60`);
		if (/[:\uFF1A\uFE55\u2236]/u.test(headline)) issues.push("headline must not be a colon-joined two-part headline");
	}
	const target = keywords?.keywords.find((k) => k.keyword.toLowerCase() === keyword.toLowerCase()) ?? null;
	const queries = (gsc?.queries ?? []).filter((q) => overlap(keyword, q.query) >= 0.99).sort((a, b) => b.impressions - a.impressions).slice(0, 15);
	const existing = (pages ?? []).filter((p) => p.status === 200).map((p) => ({ path: p.path, title: p.title, score: Math.max(overlap(keyword, `${p.title ?? ""} ${p.h1?.[0] ?? ""}`), overlap(keyword, p.path.replace(/[-/]/gu, " "))) })).filter((p) => p.score >= 0.99).sort((a, b) => b.score - a.score);
	if (existing.length) warnings.push(`Intent overlap: ${existing.map((p) => p.path).join(", ")} already target these words. Update that page or pick a distinct angle before drafting.`);
	const linkCandidates = (pages ?? []).filter((p) => p.status === 200 && p.path !== "/" && !existing.some((e) => e.path === p.path)).map((p) => ({ path: p.path, title: p.title, score: overlap(`${keyword} ${secondary.join(" ")}`, `${p.title ?? ""} ${p.h1?.[0] ?? ""}`) })).filter((p) => p.score > 0).sort((a, b) => b.score - a.score).slice(0, 6);
	if (!target && keywords) warnings.push("The target keyword is not in the DataForSEO suggestions; check spelling or choose from the list.");
	return {
		target_keyword: keyword, headline: headline ?? null, suggested_slug: slugify(headline ?? keyword), secondary_keywords: secondary, headline_issues: issues,
		target_metrics: target, search_console_queries: queries, existing_pages: existing, internal_link_candidates: linkCandidates,
		suggested_secondary: keywords ? keywords.keywords.filter((k) => k.keyword !== keyword && !secondary.includes(k.keyword)).sort((a, b) => (b.search_volume ?? 0) - (a.search_volume ?? 0)).slice(0, 10) : [], warnings,
		sources: { dataforseo: Boolean(keywords), search_console: Boolean(gsc), crawl: Boolean(pages) },
	};
}

if (import.meta.url === `file://${process.argv[1]}`) {
	try {
		const [cmd, ...args] = process.argv.slice(2);
		const project = findProject(process.cwd()) ?? (() => { throw new Error("No .content-engine/config.json found; run ce.mjs init first."); })();
		const dir = join(project.root, CONFIG_DIR, "research"); mkdirSync(dir, { recursive: true });
		const flag = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
		const readJson = (f) => (existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null);
		if (cmd === "keywords") {
			const seed = args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--")) ?? flag("seed");
			const result = await keywordSuggestions(seed, { limit: Number(flag("limit") ?? 50), location: Number(flag("location") ?? 2840), language: flag("language") ?? "en" });
			writeFileSync(join(dir, `${slugify(seed)}.keywords.json`), `${JSON.stringify(result, null, "\t")}\n`);
			console.log(JSON.stringify({ seed: result.seed, cost_usd: result.cost_usd, count: result.keywords.length, top: result.keywords.slice(0, 15) }, null, 2));
		} else if (cmd === "gsc-import") {
			const file = args[0] ?? (() => { throw new Error("usage: research.mjs gsc-import <rows.json> [--dimension query|page]"); })();
			const dimension = flag("dimension") ?? "query";
			const out = join(dir, "gsc.json"); const current = readJson(out) ?? { site: project.config.site, queries: [], pages: [] };
			const rows = normalizeGsc(readJson(file), dimension);
			current[dimension === "page" ? "pages" : "queries"] = rows; current.imported_at = new Date().toISOString();
			writeFileSync(out, `${JSON.stringify(current, null, "\t")}\n`);
			console.log(`Imported ${rows.length} ${dimension} rows into ${CONFIG_DIR}/research/gsc.json`);
		} else if (cmd === "plan") {
			const keyword = flag("keyword") ?? (() => { throw new Error("usage: research.mjs plan --keyword K [--headline H] [--secondary a,b]"); })();
			const plan = buildPlan({ keyword, headline: flag("headline"), secondary: (flag("secondary") ?? "").split(",").map((s) => s.trim()).filter(Boolean) }, {
				keywords: readJson(join(dir, `${slugify(keyword)}.keywords.json`)), gsc: readJson(join(dir, "gsc.json")), pages: readJson(join(project.root, CONFIG_DIR, "site", "pages.json"))?.pages,
			});
			writeFileSync(join(dir, `${plan.suggested_slug}.json`), `${JSON.stringify(plan, null, "\t")}\n`);
			console.log(JSON.stringify(plan, null, 2));
		} else throw new Error("usage: research.mjs <keywords|gsc-import|plan> ...");
	} catch (error) { console.error(error.message); process.exitCode = 1; }
}
