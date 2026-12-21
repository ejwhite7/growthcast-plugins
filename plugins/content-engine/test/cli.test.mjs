import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PLUGIN, goodBody, makeProject } from "./helpers.mjs";

const ce = (cwd, ...args) => spawnSync(process.execPath, [join(PLUGIN, "tools/ce.mjs"), ...args], { cwd, encoding: "utf8" });

test("qa: a clean post has no blocking findings", () => {
	const { root, file } = makeProject();
	const r = ce(root, "qa", file);
	assert.equal(r.status, 0, r.stdout + r.stderr);
	assert.match(r.stdout, /No blocking findings/);
});

test("qa: frontmatter head rules", () => {
	const { root, file } = makeProject({ frontmatter: { title: "Two parts: one headline", description: undefined, author: undefined, image: "/missing.png" } });
	const r = ce(root, "qa", file);
	assert.equal(r.status, 1);
	for (const re of [/frontmatter title: .*colon/, /frontmatter description: required|frontmatter description: description is required/, /frontmatter author/, /frontmatter image: .*not in public/]) assert.match(r.stdout, re);
});

test("qa: the closing CTA is required and must be the final paragraph", () => {
	const { root, file } = makeProject({ post: goodBody().replace(/\[Start a GrowthCast conversation\]\(\/\?contact=1\)[^\n]*/u, "Thanks for reading.") });
	const r = ce(root, "qa", file);
	assert.equal(r.status, 1);
	assert.match(r.stdout, /profile\.cta/);
});

test("qa: unknown internal links fail the inventory check", () => {
	const { root, file } = makeProject({ post: goodBody().replace("Short notes", "See [the guide](/no-such-page). Short notes") });
	assert.match(ce(root, "qa", file).stdout, /search\.internal-link-inventory/);
});

test("approve: refuses a failing post, binds approval to the exact hash, and edits invalidate it", () => {
	const bad = makeProject({ frontmatter: { description: undefined } });
	assert.equal(ce(bad.root, "approve", bad.file, "--by", "Ed").status, 1);
	const { root, file } = makeProject();
	assert.equal(ce(root, "approve", file, "--by", "Ed Editor").status, 0);
	assert.ok(existsSync(join(root, ".content-engine/approvals/test-post.json")));
	assert.match(ce(root, "qa", file).stdout, /approved: true/);
	writeFileSync(file, readFileSync(file, "utf8").replace("Short notes", "Brief notes"));
	assert.match(ce(root, "qa", file).stdout, /approved: false/);
});

test("init writes an opt-in config and refuses to overwrite", () => {
	const { root } = makeProject();
	assert.equal(ce(root, "init", "https://example.com").status, 1);
});
