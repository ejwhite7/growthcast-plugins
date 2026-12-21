import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PLUGIN, makeProject } from "./helpers.mjs";
import { basicAuth, dataForSeoCredentials } from "../tools/auth.mjs";
import { keywordSuggestions } from "../tools/dataforseo.mjs";
import { crawl, opportunities, parsePage } from "../tools/crawl.mjs";
import { buildPlan, normalizeGsc, slugify } from "../tools/research.mjs";

const page = (title, body, extra = "") => `<!doctype html><html><head><title>${title}</title>${extra}</head><body><nav><a href="/">Home</a></nav><main>${body}</main></body></html>`;
const para = (n) => `<p>${"You can plan the quarter and we're clear about owners. ".repeat(n)}</p>`;

async function withSite(routes, fn) {
	const hits = [];
	const server = createServer((req, res) => {
		hits.push(req.url);
		const r = routes[req.url];
		if (!r) { res.writeHead(404); return res.end("no"); }
		res.writeHead(r.status ?? 200, { "content-type": r.type ?? "text/html", ...(r.headers ?? {}) });
		res.end(r.body ?? "");
	});
	await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
	try { return await fn(`http://127.0.0.1:${server.address().port}`, hits); } finally { server.close(); }
}

test("auth: environment credentials win, header is base64 basic, status never prints the password", () => {
	const env = { DATAFORSEO_LOGIN: "me@example.com", DATAFORSEO_PASSWORD: "s3cret" };
	Object.assign(process.env, env);
	try {
		assert.deepEqual(dataForSeoCredentials(), { ...{ login: "me@example.com", password: "s3cret" }, source: "environment" });
		assert.equal(basicAuth({ login: "a", password: "b" }), `Basic ${Buffer.from("a:b").toString("base64")}`);
		const r = spawnSync(process.execPath, [join(PLUGIN, "tools/auth.mjs"), "status"], { encoding: "utf8", env: { ...process.env } });
		assert.equal(r.status, 0); assert.doesNotMatch(r.stdout, /s3cret/); assert.match(r.stdout, /environment/);
	} finally { for (const k of Object.keys(env)) delete process.env[k]; }
});

test("dataforseo: posts the documented body with a header-only login and normalizes items", async () => {
	let seen;
	const fetchImpl = async (url, init) => { seen = { url, init }; return Response.json({ cost: 0.0123, tasks: [{ status_code: 20000, result: [{ items: [{ keyword: "plan the quarter", keyword_info: { search_volume: 880, cpc: 2.1, competition: 0.3 }, keyword_properties: { keyword_difficulty: 41 }, search_intent_info: { main_intent: "informational" } }] }] }] }); };
	const out = await keywordSuggestions(" plan the quarter ", { credentials: { login: "l", password: "p" }, fetchImpl, limit: 10 });
	assert.match(seen.url, /dataforseo_labs\/google\/keyword_suggestions\/live$/);
	assert.equal(seen.init.headers.Authorization, basicAuth({ login: "l", password: "p" }));
	assert.doesNotMatch(seen.url, /l:p|password/);
	assert.deepEqual(JSON.parse(seen.init.body)[0], { keyword: "plan the quarter", location_code: 2840, language_code: "en", include_seed_keyword: true, limit: 10 });
	assert.equal(out.cost_usd, 0.0123);
	assert.deepEqual(out.keywords[0], { keyword: "plan the quarter", search_volume: 880, difficulty: 41, cpc: 2.1, competition: 0.3, intent: "informational" });
});

test("dataforseo: missing credentials and 401 give actionable errors", async () => {
	await assert.rejects(keywordSuggestions("x", { credentials: null }), /auth\.mjs set/);
	await assert.rejects(keywordSuggestions("x", { credentials: { login: "l", password: "p" }, fetchImpl: async () => new Response("", { status: 401 }) }), /API password/);
});

test("crawl: honours robots.txt, stays on the host, finds the opportunities", async () => {
	const long = para(80);
	await withSite({
		"/robots.txt": { type: "text/plain", body: "User-agent: *\nDisallow: /private\n" },
		"/sitemap.xml": { type: "application/xml", body: "<urlset><url><loc>__O__/blog/plan</loc><lastmod>2024-01-01</lastmod></url><url><loc>__O__/blog/thin</loc></url><url><loc>__O__/private/x</loc></url></urlset>" },
		"/": { body: page("Home", `<h1>Home</h1>${long}<a href="/blog/plan">Plan</a><a href="https://elsewhere.test/x">Out</a><a href="/private/x">P</a>`, '<meta name="description" content="A home page description that is long enough to count as a proper meta description for tests.">') },
		"/blog/plan": { body: page("Plan the quarter", `<h1>Plan the quarter</h1>${long}`, '<meta name="description" content="x">') },
		"/blog/thin": { body: page("Plan the quarter", `<h1>One</h1><h1>Two</h1>${para(5)}`) },
		"/private/x": { body: page("Secret", "<h1>S</h1>") },
	}, async (origin, hits) => {
		const sm = await fetch(`${origin}/sitemap.xml`); void sm;
		const fetchImpl = (u, i) => fetch(u, i);
		// Serve the sitemap with the real origin substituted.
		const wrapped = async (u, i) => { const r = await fetchImpl(u, i); if (String(u).endsWith("/sitemap.xml")) return new Response((await r.text()).replaceAll("__O__", origin), { headers: { "content-type": "application/xml" } }); return r; };
		const result = await crawl(origin, { max: 10, delay: 0, fetchImpl: wrapped });
		const paths = result.pages.map((p) => p.path).sort();
		assert.deepEqual(paths, ["/", "/blog/plan", "/blog/thin"]);
		assert.ok(!hits.includes("/private/x"), "robots-disallowed page never requested");
		assert.ok(result.skipped.some((s) => s.reason === "robots.txt"));
		const types = result.opportunities.map((o) => o.type);
		for (const t of ["description-length", "thin-content", "multiple-h1", "duplicate-title", "stale"]) assert.ok(types.includes(t), `${t} missing from ${types}`);
		assert.ok(result.tone.contractions_per_100_words > 0 && result.tone.you_per_100_words > 0);
	});
});

test("crawl: a redirect off the host is not followed", async () => {
	await withSite({ "/": { status: 302, headers: { location: "https://elsewhere.test/" } } }, async (origin) => {
		const result = await crawl(origin, { max: 3, delay: 0 });
		assert.equal(result.pages.length, 0);
		assert.equal(result.skipped[0].reason, "redirects off-site");
	});
});

test("parsePage decodes numeric and named entities so tone stats see real apostrophes", () => {
	const p = parsePage(page("We&#x27;ll &amp; you&#39;re", "<h1>A &mdash; B</h1><p>We&#x27;ll make sure you&rsquo;re set up well enough today.</p>"), "https://x.test/");
	assert.equal(p.title, "We'll & you're"); assert.equal(p.h1[0], "A \u2014 B");
	assert.match(p.paragraphs[0], /We'll make sure you\u2019re/);
});

test("parsePage and opportunities: orphan detection", () => {
	const p = parsePage(page("T", "<h1>H</h1><p>one two three four five six seven eight</p>", '<meta name="robots" content="noindex">'), "https://x.test/a");
	assert.equal(p.robots, "noindex"); assert.deepEqual(p.h1, ["H"]);
	const pages = [{ path: "/", status: 200, title: "Home", description: "d".repeat(80), h1: ["H"], words: 600, internal_links: ["/a"] }, { path: "/a", status: 200, title: "A", description: "d".repeat(80), h1: ["A"], words: 600, internal_links: [] }, { path: "/blog/lost", status: 200, title: "L", description: "d".repeat(80), h1: ["L"], words: 600, internal_links: [] }];
	assert.deepEqual(opportunities(pages).filter((o) => o.type === "orphan").map((o) => o.url), ["/blog/lost"]);
});

test("gsc-import accepts the Composio shape and plan merges keyword, search console and crawl data", () => {
	const raw = { successful: true, data: { rows: [{ keys: ["plan the quarter"], clicks: 4, impressions: 120, ctr: 0.033, position: 8.44 }, { keys: ["unrelated"], clicks: 1, impressions: 5, ctr: 0.2, position: 2 }] } };
	assert.deepEqual(normalizeGsc(raw, "query")[0], { query: "plan the quarter", clicks: 4, impressions: 120, ctr: 0.033, position: 8.4 });
	assert.equal(normalizeGsc({ data: {} }, "query").length, 0, "missing rows is valid no-data");
	const plan = buildPlan({ keyword: "plan the quarter", headline: "Plan the quarter: a guide", secondary: ["owners"] }, {
		keywords: { keywords: [{ keyword: "plan the quarter", search_volume: 880 }, { keyword: "quarterly planning template", search_volume: 2000 }] },
		gsc: { queries: normalizeGsc(raw, "query") },
		pages: [{ status: 200, path: "/blog/plan-the-quarter", title: "Plan the quarter with owners", h1: ["Plan the quarter"] }, { status: 200, path: "/blog/owners", title: "Who owns a decision", h1: ["Owners"] }],
	});
	assert.match(plan.headline_issues[0], /colon/);
	assert.equal(plan.existing_pages[0].path, "/blog/plan-the-quarter");
	assert.match(plan.warnings[0], /Intent overlap/);
	assert.equal(plan.search_console_queries.length, 1);
	assert.equal(plan.suggested_secondary[0].keyword, "quarterly planning template");
	assert.deepEqual(plan.internal_link_candidates.map((p) => p.path), ["/blog/owners"]);
	assert.equal(slugify("Plan the Quarter, Fast!"), "plan-the-quarter-fast");
});

test("research CLI: gsc-import then plan write files under .content-engine/research", () => {
	const { root } = makeProject();
	const run = (...a) => spawnSync(process.execPath, [join(PLUGIN, "tools/research.mjs"), ...a], { cwd: root, encoding: "utf8" });
	writeFileSync(join(root, "rows.json"), JSON.stringify({ data: { rows: [{ keys: ["plan quarter owners"], clicks: 2, impressions: 40, ctr: 0.05, position: 11 }] } }));
	assert.equal(run("gsc-import", "rows.json").status, 0);
	mkdirSync(join(root, ".content-engine/site"), { recursive: true });
	const r = run("plan", "--keyword", "plan quarter owners", "--headline", "Plan the quarter with owners", "--secondary", "owners, review");
	assert.equal(r.status, 0, r.stderr);
	const saved = JSON.parse(readFileSync(join(root, ".content-engine/research/plan-the-quarter-with-owners.json"), "utf8"));
	assert.equal(saved.search_console_queries[0].query, "plan quarter owners");
	assert.deepEqual(saved.sources, { dataforseo: false, search_console: true, crawl: false });
});
