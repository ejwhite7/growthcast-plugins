import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PLUGIN, goodBody, makeProject } from "./helpers.mjs";
import { markdownToHtml } from "../tools/markdown.mjs";
import { findProject, loadPost, writeApproval } from "../tools/lib.mjs";
import { gate, publish } from "../tools/publish.mjs";
import { ghostToken } from "../tools/adapters/ghost.mjs";

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(30)]);
const noBlock = async (project, file) => ({ ...(await import("../tools/lib.mjs")).loadPost(project, file), head: [], blocking: [] });

function setup(cms, extra = {}) {
	const p = makeProject({ extraFiles: { "public/blog/art/a.png": PNG, ...extra }, frontmatter: { image: "/blog/art/a.png" } });
	const cfg = JSON.parse(readFileSync(join(p.root, ".content-engine/config.json"), "utf8"));
	writeFileSync(join(p.root, ".content-engine/config.json"), JSON.stringify({ ...cfg, cms }));
	return { ...p, project: findProject(p.root) };
}
const approve = (project, file) => { const { article } = loadPost(project, file); const a = writeApproval(project, article.slug, article.content_sha256, "Owner"); execFileSync("mkdir", ["-p", join(a.path, "..")]); writeFileSync(a.path, JSON.stringify(a.body)); };
function fakeFetch(handler) {
	const calls = [];
	const fn = async (url, init = {}) => { calls.push({ url: String(url), method: init.method, headers: init.headers ?? {}, body: init.body }); const r = handler(String(url), init, calls.length); const st = r.status ?? 200; return { ok: st < 400, status: st, text: async () => JSON.stringify(r.body ?? {}) }; };
	fn.calls = calls; return fn;
}
const env = (a) => { process.env[`CONTENT_ENGINE_${a.toUpperCase()}_CREDENTIAL`] = a === "wordpress" ? "ed:app pass" : a === "ghost" ? "abc:00ff" : "tok_123"; };

test("markdown: escapes, converts, rewrites links, drops the H1", () => {
	const html = markdownToHtml("# T\n\nHello <script>x</script> **bold** and *em* [go](/a) ![alt text](/i.png)\n\n- one\n- two\n\n```\n<b>\n```", { dropH1: true, rewrite: (u) => (u.startsWith("/") ? `https://x.com${u}` : u) });
	assert.ok(!html.includes("<h1>") && !html.includes("<script>"));
	assert.match(html, /<strong>bold<\/strong>/); assert.match(html, /<a href="https:\/\/x.com\/a">go<\/a>/); assert.match(html, /<img src="https:\/\/x.com\/i.png" alt="alt text">/);
	assert.match(html, /<ul><li>one<\/li><li>two<\/li><\/ul>/); assert.match(html, /<code>&lt;b&gt;/);
	assert.match(markdownToHtml("[x](javascript:alert(1))"), /href="#"/);
	assert.match(markdownToHtml('![A leader pins a card](/a.png "Naming the decision first")'), /^<p><img src="\/a.png" alt="A leader pins a card" title="Naming the decision first"><\/p>$/);
	assert.match(markdownToHtml('[go](/a "tip")'), /<a href="\/a" title="tip">go<\/a>/);
});

test("gate: draft needs nothing; live needs approval of the exact hash; schedule needs a future time", async () => {
	const { project, file } = setup({ adapter: "git" });
	assert.deepEqual(await gate(project, file, "draft"), []);
	assert.match((await gate(project, file, "live", undefined, { checker: noBlock })).join(), /no approval/);
	approve(project, file);
	assert.deepEqual(await gate(project, file, "live", undefined, { checker: noBlock }), []);
	writeFileSync(file, readFileSync(file, "utf8").replace("Start with intake.", "Begin with intake."));
	assert.match((await gate(project, file, "live", undefined, { checker: noBlock })).join(), /hash mismatch/);
	assert.match((await gate(project, file, "schedule", "2020-01-01T00:00:00Z", { checker: noBlock })).join(), /future/);
	assert.match((await gate(project, file, "schedule", undefined, { checker: noBlock })).join(), /--at/);
});

test("a live push with a failing QA is refused before any network call", async () => {
	const { project, file } = setup({ adapter: "ghost", ghost: { url: "https://g.example.com" } }); env("ghost"); approve(project, file);
	const f = fakeFetch(() => ({ body: {} }));
	await assert.rejects(publish(project, file, { mode: "live", fetchImpl: f, checker: async (p, fl) => ({ ...loadPost(p, fl), head: [{ field: "title", message: "bad" }], blocking: [] }) }), /blocking findings/);
	assert.equal(f.calls.length, 0);
});

test("wordpress: uploads media, creates tags, drafts, then updates the same post", async () => {
	const { project, file } = setup({ adapter: "wordpress", wordpress: { site: "https://wp.example.com" } }); env("wordpress");
	const f = fakeFetch((url, init) => {
		if (url.endsWith("/media")) return { body: { id: 7, source_url: "https://wp.example.com/u/a.png" } };
		if (url.includes("/tags?")) return { body: [] };
		if (url.endsWith("/tags")) return { body: { id: 3 } };
		return { body: { id: 42, link: "https://wp.example.com/?p=42", status: JSON.parse(init.body).status } };
	});
	const r = await publish(project, file, { mode: "draft", fetchImpl: f });
	assert.equal(r.remote_id, "42"); assert.equal(r.status, "draft");
	const post = f.calls.find((c) => c.url.endsWith("/posts"));
	const body = JSON.parse(post.body);
	assert.equal(body.featured_media, 7); assert.deepEqual(body.tags, [3]); assert.equal(body.status, "draft");
	assert.match(post.headers.authorization, /^Basic /); assert.ok(!JSON.stringify(f.calls).includes("app pass"), "secret is only base64 in the header");
	await publish(project, file, { mode: "draft", fetchImpl: f });
	assert.ok(f.calls.some((c) => c.url.endsWith("/posts/42")), "second push updates, not duplicates");
});

test("wordpress: live and schedule set status and date after approval", async () => {
	const { project, file } = setup({ adapter: "wordpress", wordpress: { site: "https://wp.example.com" } }); env("wordpress"); approve(project, file);
	const f = fakeFetch((url, init) => (url.endsWith("/media") ? { body: { id: 1, source_url: "https://wp.example.com/a.png" } } : url.includes("/tags") ? { body: [{ id: 1, name: "Planning" }] } : { body: { id: 9, link: "https://wp.example.com/p", status: JSON.parse(init.body).status } }));
	const at = new Date(Date.now() + 86400000).toISOString();
	const r = await publish(project, file, { mode: "schedule", at, fetchImpl: f, checker: noBlock });
	assert.equal(r.status, "future"); assert.equal(JSON.parse(f.calls.at(-1).body).date, at);
});

test("ghost: signs a JWT, uploads images, sends html and creates a draft", async () => {
	const { project, file } = setup({ adapter: "ghost", ghost: { url: "https://g.example.com" } }); env("ghost");
	const f = fakeFetch((url) => (url.includes("/images/upload/") ? { body: { images: [{ url: "https://g.example.com/content/a.png" }] } } : { body: { posts: [{ id: "p1", url: "https://g.example.com/x/", status: "draft", updated_at: "t1" }] } }));
	const r = await publish(project, file, { mode: "draft", fetchImpl: f });
	assert.equal(r.remote_id, "p1");
	const c = f.calls.find((x) => x.url.includes("/posts/?source=html"));
	assert.match(c.headers.authorization, /^Ghost [\w-]+\.[\w-]+\.[\w-]+$/);
	const doc = JSON.parse(c.body).posts[0];
	assert.equal(doc.status, "draft"); assert.equal(doc.feature_image, "https://g.example.com/content/a.png"); assert.ok(!doc.html.includes("<h1>"));
	assert.equal(ghostToken("abc:00ff", 1000).split(".").length, 3);
	await publish(project, file, { mode: "draft", fetchImpl: f });
	const put = f.calls.find((x) => x.method === "PUT"); assert.ok(put.url.includes("/posts/p1/")); assert.equal(JSON.parse(put.body).posts[0].updated_at, "t1");
});

test("webflow: staged item for draft, live endpoint for live, fields come from config", async () => {
	const { project, file } = setup({ adapter: "webflow", webflow: { collectionId: "col1", fields: { name: "name", slug: "slug", body: "post-body", description: "summary" } } }); env("webflow"); approve(project, file);
	const f = fakeFetch(() => ({ body: { id: "it1" } }));
	await publish(project, file, { mode: "draft", fetchImpl: f });
	assert.ok(f.calls[0].url.endsWith("/collections/col1/items")); assert.equal(JSON.parse(f.calls[0].body).isDraft, true);
	assert.equal(JSON.parse(f.calls[0].body).fieldData.summary.length > 0, true);
	await publish(project, file, { mode: "live", fetchImpl: f, checker: noBlock });
	assert.ok(f.calls[1].url.endsWith("/collections/col1/items/it1/live")); assert.equal(f.calls[1].method, "PATCH"); assert.equal(JSON.parse(f.calls[1].body).isDraft, false);
	await assert.rejects(publish(project, file, { mode: "schedule", at: new Date(Date.now() + 9e7).toISOString(), fetchImpl: f, checker: noBlock }), /can't schedule/);
});

test("beehiiv: no drafts, needs the audience acknowledgement, never edits an existing post", async () => {
	const { project, file } = setup({ adapter: "beehiiv", beehiiv: { publicationId: "pub_abc" } }); env("beehiiv"); approve(project, file);
	const f = fakeFetch(() => ({ body: { data: { id: "post_1", web_url: "https://b.example/p", status: "confirmed" } } }));
	await assert.rejects(publish(project, file, { mode: "draft", fetchImpl: f }), /can't draft/);
	await assert.rejects(publish(project, file, { mode: "live", fetchImpl: f, checker: noBlock }), /--emails-subscribers/);
	assert.equal(f.calls.length, 0);
	const r = await publish(project, file, { mode: "live", fetchImpl: f, checker: noBlock, flags: { emailsSubscribers: true } });
	assert.equal(r.remote_id, "post_1"); assert.equal(JSON.parse(f.calls[0].body).thumbnail_image_url, "https://example.com/blog/art/a.png");
	assert.equal((await publish(project, file, { mode: "live", fetchImpl: f, checker: noBlock, flags: { emailsSubscribers: true } })).unchanged, true, "same hash and mode is a no-op");
});

test("credentials go only to https origins and a missing credential is a clear error", async () => {
	const { project, file } = setup({ adapter: "wordpress", wordpress: { site: "http://wp.example.com" } }); env("wordpress");
	await assert.rejects(publish(project, file, { mode: "draft", fetchImpl: fakeFetch(() => ({})) }), /must use https/);
	delete process.env.CONTENT_ENGINE_GHOST_CREDENTIAL;
	const g = setup({ adapter: "ghost", ghost: { url: "https://g.example.com" } });
	await assert.rejects(publish(g.project, g.file, { mode: "draft", fetchImpl: fakeFetch(() => ({})), flags: {} }), /No ghost credential/);
});

test("dry run sends nothing; the CLI refuses live without approval with exit 3", async () => {
	const { project, file, root } = setup({ adapter: "ghost", ghost: { url: "https://g.example.com" } });
	const f = fakeFetch(() => ({}));
	const r = await publish(project, file, { mode: "draft", fetchImpl: f, flags: { dryRun: true } });
	assert.equal(r.dry_run, true); assert.deepEqual(r.uploads, ["/blog/art/a.png"]); assert.equal(f.calls.length, 0);
	const cli = spawnSync(process.execPath, [join(PLUGIN, "tools/publish.mjs"), "live", file], { cwd: root, encoding: "utf8" });
	assert.equal(cli.status, 3); assert.match(cli.stderr, /no approval/);
});

test("git adapter: draft flag, then a local commit on live, no push", async () => {
	const { project, file, root } = setup({ adapter: "git" }); approve(project, file);
	const g = (...a) => execFileSync("git", a, { cwd: root, encoding: "utf8" });
	g("init", "-q"); g("config", "user.email", "t@t.test"); g("config", "user.name", "T"); g("add", "-A"); g("commit", "-qm", "init");
	await publish(project, file, { mode: "draft" });
	assert.match(readFileSync(file, "utf8"), /draft: true/);
	const r = await publish(project, file, { mode: "live", checker: noBlock });
	assert.match(readFileSync(file, "utf8"), /draft: false/); assert.equal(r.status, "committed (not pushed)");
	assert.match(g("log", "-1", "--format=%s"), /^Publish: /);
	await assert.rejects(publish(project, file, { mode: "schedule", at: new Date(Date.now() + 9e7).toISOString(), checker: noBlock }), /can't schedule/);
});

test("hook: a draft push asks, a live push of an unapproved post is denied", () => {
	const { root } = setup({ adapter: "ghost", ghost: { url: "https://g.example.com" } });
	const run = (command) => JSON.parse(spawnSync(process.execPath, [join(PLUGIN, "tools/hook.mjs")], { input: JSON.stringify({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command }, cwd: root }), encoding: "utf8" }).stdout).hookSpecificOutput.permissionDecision;
	assert.equal(run("node tools/publish.mjs draft src/content/blog/test-post.md"), "ask");
	assert.equal(run("node tools/publish.mjs live src/content/blog/test-post.md"), "deny");
	assert.equal(run("node tools/publish.mjs draft src/content/blog/test-post.md && node tools/publish.mjs live src/content/blog/test-post.md"), "deny");
});
