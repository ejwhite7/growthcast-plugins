#!/usr/bin/env node
// Crawl the user's own site (the host in config.site only) and write .content-engine/site/{pages,profile}.json.
//   node tools/crawl.mjs [--max 40] [--delay 250]
// Polite by design: same host only, robots.txt Disallow for "*" honoured, one request at a time, sitemap first.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CONFIG_DIR, findProject } from "./lib.mjs";

const UA = "content-engine-crawler (+https://growthcast.app)";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "\u2019", lsquo: "\u2018", mdash: "\u2014", ndash: "\u2013" };
const decode = (s) => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|([a-z]+));/giu, (m, hex, dec, name) => {
	if (name) return NAMED[name.toLowerCase()] ?? m;
	const code = hex ? parseInt(hex, 16) : Number(dec);
	return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m;
});
const strip = (html) => decode(html.replace(/<(script|style|noscript|svg|nav|footer|header)\b[\s\S]*?<\/\1>/giu, " ").replace(/<[^>]+>/gu, " ")).replace(/\s+/gu, " ").trim();
const attr = (tag, name) => tag.match(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "iu"))?.slice(2).find((v) => v !== undefined);

export function parsePage(html, url) {
	const metas = [...html.matchAll(/<meta\b[^>]*>/giu)].map((m) => m[0]);
	const meta = (key) => { const t = metas.find((m) => attr(m, "name")?.toLowerCase() === key); return t ? decode(attr(t, "content") ?? "") : null; };
	const tags = (n) => [...html.matchAll(new RegExp(`<h${n}\\b[^>]*>([\\s\\S]*?)</h${n}>`, "giu"))].map((m) => strip(m[1])).filter(Boolean);
	const canonical = [...html.matchAll(/<link\b[^>]*>/giu)].map((m) => m[0]).find((l) => attr(l, "rel")?.toLowerCase() === "canonical");
	const main = html.match(/<(main|article)\b[\s\S]*<\/\1>/iu)?.[0] ?? html.match(/<body\b[\s\S]*<\/body>/iu)?.[0] ?? html;
	const paragraphs = [...main.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/giu)].map((m) => strip(m[1])).filter((p) => p.split(" ").length > 6);
	const links = [...html.matchAll(/<a\b[^>]*>/giu)].map((m) => attr(m[0], "href")).filter(Boolean).flatMap((h) => { try { return [new URL(decode(h), url)]; } catch { return []; } });
	const text = strip(main);
	return {
		title: decode(html.match(/<title[^>]*>([\s\S]*?)<\/title>/iu)?.[1].trim() ?? "") || null,
		description: meta("description"), robots: meta("robots"), canonical: canonical ? attr(canonical, "href") ?? null : null,
		h1: tags(1), h2: tags(2), words: text ? text.split(" ").length : 0, paragraphs, links,
	};
}

async function robotsDisallows(origin, fetchImpl) {
	try {
		const r = await fetchImpl(`${origin}/robots.txt`, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(10_000) });
		if (!r.ok) return [];
		const rules = []; let applies = false;
		for (const raw of (await r.text()).split(/\r?\n/u)) {
			const line = raw.replace(/#.*/u, "").trim(); const [k, ...v] = line.split(":"); const value = v.join(":").trim();
			if (/^user-agent$/iu.test(k)) applies = value === "*";
			else if (applies && /^disallow$/iu.test(k) && value) rules.push(value);
		}
		return rules;
	} catch { return []; }
}

async function sitemapUrls(origin, fetchImpl, host) {
	const out = []; const seen = new Set();
	const visit = async (url, depth) => {
		if (seen.has(url) || depth > 2) return; seen.add(url);
		try {
			const r = await fetchImpl(url, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(10_000) });
			if (!r.ok) return;
			const xml = await r.text();
			for (const block of xml.matchAll(/<(url|sitemap)>([\s\S]*?)<\/\1>/giu)) {
				const loc = decode(block[2].match(/<loc>\s*([^<\s]+)\s*<\/loc>/iu)?.[1] ?? "");
				if (!loc || new URL(loc).host.replace(/^www\./u, "") !== host) continue;
				if (block[1].toLowerCase() === "sitemap") await visit(loc, depth + 1);
				else out.push({ url: loc, lastmod: block[2].match(/<lastmod>\s*([^<\s]+)\s*<\/lastmod>/iu)?.[1] ?? null });
			}
		} catch { /* a missing or broken sitemap just means fewer seeds */ }
	};
	await visit(`${origin}/sitemap.xml`, 0);
	return out;
}

const normalize = (u) => { const x = new URL(u); x.hash = ""; x.search = ""; return x.href.replace(/\/$/u, "") || x.origin; };

export function toneStats(pages) {
	const text = pages.flatMap((p) => p.paragraphs).join(" ");
	const words = text.split(/\s+/u).filter(Boolean);
	const sentences = text.split(/(?<=[.!?])\s+/u).filter((s) => s.length > 1);
	const per100 = (n) => (words.length ? Math.round((n / words.length) * 1000) / 10 : 0);
	return {
		sample_words: words.length,
		avg_sentence_words: sentences.length ? Math.round((words.length / sentences.length) * 10) / 10 : 0,
		contractions_per_100_words: per100((text.match(/\b\w+['\u2019](s|t|re|ve|ll|d|m)\b/giu) ?? []).length),
		you_per_100_words: per100((text.match(/\b(you|your|you're)\b/giu) ?? []).length),
		em_dashes: (text.match(/\u2014/gu) ?? []).length,
		avg_paragraph_words: pages.flatMap((p) => p.paragraphs).length ? Math.round(words.length / pages.flatMap((p) => p.paragraphs).length) : 0,
		excerpts: pages.filter((p) => p.paragraphs[0]).slice(0, 3).map((p) => ({ url: p.url, text: p.paragraphs[0].slice(0, 300) })),
	};
}

export function opportunities(pages, { now = Date.now(), blogPath = "/blog" } = {}) {
	const out = []; const add = (type, url, detail) => out.push({ type, url, detail });
	const inbound = new Map(pages.map((p) => [p.path, 0]));
	for (const p of pages) for (const l of new Set(p.internal_links)) if (l !== p.path && inbound.has(l)) inbound.set(l, inbound.get(l) + 1);
	const titles = new Map();
	for (const p of pages) {
		if (p.status !== 200) { add("broken", p.path, `HTTP ${p.status}`); continue; }
		if (/noindex/iu.test(p.robots ?? "")) { add("noindex", p.path, "page asks not to be indexed"); continue; }
		if (!p.title) add("missing-title", p.path, "no <title>"); else { if ([...p.title].length > 60) add("long-title", p.path, `${[...p.title].length} characters`); titles.set(p.title, [...(titles.get(p.title) ?? []), p.path]); }
		if (!p.description) add("missing-description", p.path, "no meta description"); else if (p.description.length < 70 || p.description.length > 160) add("description-length", p.path, `${p.description.length} characters; aim for 70 to 160`);
		if (p.h1.length === 0) add("missing-h1", p.path, "no H1"); else if (p.h1.length > 1) add("multiple-h1", p.path, `${p.h1.length} H1s`);
		if (p.path.startsWith(`${blogPath}/`) && p.words < 500) add("thin-content", p.path, `${p.words} words`);
		if (p.path !== "/" && inbound.get(p.path) === 0) add("orphan", p.path, "no internal links point here from crawled pages");
		if (p.lastmod && now - Date.parse(p.lastmod) > 548 * 864e5) add("stale", p.path, `last modified ${p.lastmod.slice(0, 10)}`);
	}
	for (const [title, paths] of titles) if (paths.length > 1) add("duplicate-title", paths.join(", "), `"${title}"`);
	return out;
}

export async function crawl(site, { max = 40, delay = 250, blogPath = "/blog", fetchImpl = fetch } = {}) {
	const origin = new URL(site).origin; const host = new URL(site).host.replace(/^www\./u, "");
	const blocked = await robotsDisallows(origin, fetchImpl);
	const allowed = (path) => !blocked.some((rule) => path.startsWith(rule));
	const sitemap = await sitemapUrls(origin, fetchImpl, host);
	const queue = [origin, ...sitemap.map((s) => s.url)]; const lastmod = new Map(sitemap.map((s) => [normalize(s.url), s.lastmod]));
	const seen = new Set(); const pages = []; const skipped = [];
	while (queue.length && pages.length < max) {
		const raw = queue.shift(); let key; try { key = normalize(raw); } catch { continue; }
		if (seen.has(key)) continue; seen.add(key);
		const u = new URL(key); if (u.host.replace(/^www\./u, "") !== host || !/^https?:$/u.test(u.protocol)) continue;
		if (!allowed(u.pathname)) { skipped.push({ url: key, reason: "robots.txt" }); continue; }
		try {
			let url = key, r;
			for (let hop = 0; hop < 4; hop++) {
				r = await fetchImpl(url, { redirect: "manual", headers: { "user-agent": UA, accept: "text/html" }, signal: AbortSignal.timeout(10_000) });
				const next = r.status >= 300 && r.status < 400 ? r.headers.get("location") : null;
				if (!next) break;
				const target = new URL(next, url);
				if (target.host.replace(/^www\./u, "") !== host) { r = null; break; }
				url = target.href;
			}
			if (!r) { skipped.push({ url: key, reason: "redirects off-site" }); continue; }
			const path = new URL(url).pathname.replace(/\/$/u, "") || "/";
			if (r.status !== 200 || !/html/iu.test(r.headers.get("content-type") ?? "")) { if (r.status !== 200) pages.push({ url, path, status: r.status, title: null, description: null, robots: null, canonical: null, h1: [], h2: [], words: 0, paragraphs: [], internal_links: [], lastmod: lastmod.get(key) ?? null }); continue; }
			const html = (await r.text()).slice(0, 1_500_000);
			const p = parsePage(html, url);
			const internal = p.links.filter((l) => l.host.replace(/^www\./u, "") === host && /^https?:$/u.test(l.protocol));
			for (const l of internal) queue.push(l.href);
			pages.push({ url, path, status: 200, title: p.title, description: p.description, robots: p.robots, canonical: p.canonical, h1: p.h1, h2: p.h2.slice(0, 12), words: p.words, paragraphs: p.paragraphs.slice(0, 8), internal_links: [...new Set(internal.map((l) => l.pathname.replace(/\/$/u, "") || "/"))], lastmod: lastmod.get(key) ?? null });
		} catch (error) { skipped.push({ url: key, reason: error.message }); }
		if (delay) await sleep(delay);
	}
	const blog = pages.filter((p) => p.status === 200 && p.path.startsWith(`${blogPath}/`));
	return { site: origin, crawled_at: new Date().toISOString(), pages, skipped, tone: toneStats(blog.length ? blog : pages.filter((p) => p.status === 200)), opportunities: opportunities(pages, { blogPath }) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
	try {
		const project = findProject(process.cwd()) ?? (() => { throw new Error("No .content-engine/config.json found; run ce.mjs init first."); })();
		const flag = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
		const result = await crawl(project.config.site, { max: flag("max", 40), delay: flag("delay", 250), blogPath: project.config.blogPath });
		const dir = join(project.root, CONFIG_DIR, "site"); mkdirSync(dir, { recursive: true });
		const { pages, ...profile } = result;
		writeFileSync(join(dir, "pages.json"), `${JSON.stringify({ site: result.site, crawled_at: result.crawled_at, pages }, null, "\t")}\n`);
		writeFileSync(join(dir, "profile.json"), `${JSON.stringify({ ...profile, page_count: pages.length }, null, "\t")}\n`);
		const counts = {}; for (const o of result.opportunities) counts[o.type] = (counts[o.type] ?? 0) + 1;
		console.log(JSON.stringify({ crawled: pages.length, skipped: result.skipped.length, tone: result.tone, opportunity_counts: counts, wrote: [`${CONFIG_DIR}/site/pages.json`, `${CONFIG_DIR}/site/profile.json`] }, null, 2));
	} catch (error) { console.error(error.message); process.exitCode = 1; }
}
