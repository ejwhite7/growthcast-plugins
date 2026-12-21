#!/usr/bin/env node
// Push a post to the CMS the project uses.
//   publish.mjs draft    <post> [--adapter wordpress]                  create or update a draft; no approval needed
//   publish.mjs live     <post> [--adapter ...]                        go live; needs QA to pass and the approval of this exact content hash
//   publish.mjs schedule <post> --at <ISO time> [--adapter ...]        same gate, plus a future time
// Flags: --dry-run (show what would be sent, send nothing), --push (git adapter), --emails-subscribers (beehiiv).
// The CMS and its settings live in .content-engine/config.json under "cms": { "adapter": "ghost", "ghost": { "url": "https://..." } }.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { cmsCredential } from "./auth.mjs";
import { checkPost, CONFIG_DIR, findProject, loadPost, renderFindings } from "./lib.mjs";
import { markdownToHtml } from "./markdown.mjs";
import * as git from "./adapters/git.mjs";
import * as ghost from "./adapters/ghost.mjs";
import * as beehiiv from "./adapters/beehiiv.mjs";
import * as webflow from "./adapters/webflow.mjs";
import * as wordpress from "./adapters/wordpress.mjs";

export const ADAPTERS = { git, ghost, beehiiv, webflow, wordpress };
const stateFile = (project, slug, adapter) => join(project.root, CONFIG_DIR, "publish", `${slug}.${adapter}.json`);
const sha = (b) => createHash("sha256").update(b).digest("hex");

/** The gate. Returns a list of reasons the push must not happen; empty means it may. Drafts need nothing, live and schedule need QA and the exact approved hash. */
export async function gate(project, file, mode, at, { checker = checkPost } = {}) {
	const reasons = [];
	if (mode === "schedule") {
		const t = Date.parse(at ?? "");
		if (!at || Number.isNaN(t)) reasons.push("schedule needs --at with an ISO time, for example 2026-12-28T09:00:00-05:00.");
		else if (t <= Date.now() + 60_000) reasons.push("--at must be in the future.");
	}
	if (mode === "draft") return reasons;
	const result = await checker(project, file);
	const blocking = renderFindings(result);
	if (blocking.length) reasons.push(`QA has blocking findings:\n  - ${blocking.join("\n  - ")}`);
	const { article } = result;
	if (!article.approval) reasons.push("This post has no approval. The owner approves the exact version with `ce.mjs approve <post> --by <name>`.");
	else if (article.approval.content_sha256 !== article.content_sha256) reasons.push("The post changed after it was approved (hash mismatch). Approve the current version again.");
	return reasons;
}

export function plan(project, file) {
	const { article, frontmatter } = loadPost(project, file);
	const site = project.config.site.replace(/\/$/u, "");
	const localImages = [...new Set([frontmatter.image, ...[...article.body.matchAll(/!\[[^\]]*\]\((\/[^)\s]+)/gu)].map((m) => m[1])].filter((p) => typeof p === "string" && p.startsWith("/")))];
	const uploads = localImages.map((p) => ({ path: p, name: basename(p), file: join(project.root, project.config.publicDir, p) })).filter((u) => existsSync(u.file));
	const post = { slug: article.slug, file: basename(file), title: article.title, description: article.description, tags: Array.isArray(frontmatter.tags) ? frontmatter.tags : [], image: frontmatter.image, artwork: frontmatter.artwork, thumbnail: frontmatter.thumbnail, bodyImages: localImages };
	return { article, post, site, uploads };
}

export async function publish(project, file, { mode, at, adapter, flags = {}, fetchImpl = globalThis.fetch, checker } = {}) {
	const cms = project.config.cms ?? {};
	const name = adapter ?? cms.adapter;
	const impl = ADAPTERS[name] ?? (() => { throw new Error(`No CMS adapter chosen. Set cms.adapter in ${CONFIG_DIR}/config.json or pass --adapter (${Object.keys(ADAPTERS).join(", ")}).`); })();
	if (!impl.modes.includes(mode)) throw new Error(`${name} can't ${mode}. It supports: ${impl.modes.join(", ")}.`);
	const reasons = await gate(project, file, mode, at, { checker });
	if (reasons.length) throw Object.assign(new Error(`Not publishing:\n- ${reasons.join("\n- ")}`), { gate: true });
	const { article, post, site, uploads } = plan(project, file);
	const html = markdownToHtml(article.body, { dropH1: true, rewrite: (u) => (u.startsWith("/") && !uploads.some((x) => x.path === u) ? `${site}${u}` : u) });
	const prior = existsSync(stateFile(project, post.slug, name)) ? JSON.parse(readFileSync(stateFile(project, post.slug, name), "utf8")) : null;
	if (prior && prior.content_sha256 === article.content_sha256 && prior.mode === mode && mode !== "draft") return { ...prior, unchanged: true };
	if (flags.dryRun) return { dry_run: true, adapter: name, mode, at, slug: post.slug, updates_existing: Boolean(prior?.remote_id), uploads: uploads.map((u) => u.path), html_bytes: html.length };
	const credential = name === "git" ? null : cmsCredential(name)?.value ?? (() => { throw new Error(`No ${name} credential. The user runs \`node tools/auth.mjs set ${name}\` in their own terminal, or sets CONTENT_ENGINE_${name.toUpperCase()}_CREDENTIAL.`); })();
	const ctx = { adapter: name, project, config: cms[name] ?? {}, credential, fetch: fetchImpl };
	const files = uploads.map((u) => ({ ...u, bytes: readFileSync(u.file) }));
	const result = await impl.push(ctx, { post, html, mode, at, state: prior, uploads: files, siteUrl: site, flags });
	const record = { adapter: name, mode, ...result, content_sha256: article.content_sha256, pushed_at: new Date().toISOString(), media_sha256: Object.fromEntries(files.map((f) => [f.path, sha(f.bytes)])) };
	mkdirSync(dirname(stateFile(project, post.slug, name)), { recursive: true });
	writeFileSync(stateFile(project, post.slug, name), `${JSON.stringify(record, null, "\t")}\n`);
	return record;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
	try {
		const args = process.argv.slice(2);
		const [mode, file] = args;
		const opt = (n) => { const i = args.indexOf(n); return i > 0 ? args[i + 1] : undefined; };
		if (!["draft", "live", "schedule"].includes(mode) || !file) throw new Error("usage: publish.mjs <draft|live|schedule> <post> [--adapter name] [--at ISO] [--dry-run]");
		const project = findProject(process.cwd()) ?? (() => { throw new Error("No .content-engine/config.json found; run ce.mjs init first."); })();
		const r = await publish(project, file, { mode, at: opt("--at"), adapter: opt("--adapter"), flags: { dryRun: args.includes("--dry-run"), push: args.includes("--push"), emailsSubscribers: args.includes("--emails-subscribers") } });
		console.log(JSON.stringify(r, null, 2));
	} catch (error) { console.error(error.message); process.exitCode = error.gate ? 3 : 1; }
}
