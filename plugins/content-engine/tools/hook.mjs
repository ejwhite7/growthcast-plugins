#!/usr/bin/env node
// Hook dispatcher. Silent in any folder without .content-engine/config.json.
//   PostToolUse(Write|Edit|MultiEdit): run frontmatter + QA on a changed post; exit 2 feeds findings back to Claude.
//   PreToolUse(publish tools): deny when an unapproved or edited post is involved, otherwise ask a human.
//   Stop: block ending the turn while a changed post still has blocking findings.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { checkPost, findProject, isPostPath, listPosts, loadPost, renderFindings } from "./lib.mjs";

const input = JSON.parse(readFileSync(0, "utf8") || "{}");
const project = findProject(input.cwd ?? process.cwd());
if (!project) process.exit(0);

const say = (obj) => { console.log(JSON.stringify(obj)); process.exit(0); };
const block = (lines) => { console.error(`content-engine QA: fix before continuing\n- ${lines.join("\n- ")}`); process.exit(2); };

async function reviewFile(file) {
	try {
		return renderFindings(await checkPost(project, file));
	} catch (error) {
		return [error.message];
	}
}

const event = input.hook_event_name;
if (event === "PostToolUse") {
	const file = input.tool_input?.file_path;
	if (!file || !isPostPath(project, resolve(input.cwd ?? project.root, file))) process.exit(0);
	const lines = await reviewFile(resolve(input.cwd ?? project.root, file));
	if (lines.length) block(lines);
} else if (event === "Stop") {
	if (input.stop_hook_active) process.exit(0);
	let changed = [];
	try {
		const out = execFileSync("git", ["status", "--porcelain", "--", project.config.blogDir], { cwd: project.root, encoding: "utf8" });
		changed = out.split("\n").map((l) => l.slice(3).trim()).filter((f) => f && !f.endsWith("/") && /\.mdx?$/u.test(f));
	} catch { process.exit(0); }
	const problems = [];
	for (const f of changed) for (const line of await reviewFile(join(project.root, f))) problems.push(`${f}: ${line}`);
	if (problems.length) block(problems);
} else if (event === "PreToolUse") {
	const pattern = new RegExp(project.config.publishGuard ?? "(publish|schedule)|tools/publish\\.mjs", "iu");
	const name = input.tool_name ?? "";
	const probe = name === "Bash" ? String(input.tool_input?.command ?? "") : name;
	if (!pattern.test(probe)) process.exit(0);
	// A draft push needs no approval (nothing goes live), but it still sends content out, so a person confirms it.
	if (name === "Bash" && /tools\/publish\.mjs["']?\s+draft\b/u.test(probe) && !/(?:^|[\s;&|])(live|schedule)\b/u.test(probe.replace(/tools\/publish\.mjs["']?\s+draft\b/u, "")))
		say({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "ask", permissionDecisionReason: "content-engine: pushing a draft to the CMS. Confirm." } });
	const haystack = JSON.stringify(input.tool_input ?? {}).toLowerCase();
	const involved = [];
	for (const f of listPosts(project)) {
		const { article, frontmatter } = loadPost(project, join(project.root, project.config.blogDir, f));
		if (haystack.includes(article.slug) || (frontmatter.title && haystack.includes(String(frontmatter.title).toLowerCase()))) involved.push(article);
	}
	const bad = involved.filter((a) => a.approval?.content_sha256 !== a.content_sha256);
	if (bad.length)
		say({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: `content-engine: ${bad.map((a) => a.slug).join(", ")} has no approval for its current content hash. Run QA, then approve the exact version.` } });
	say({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "ask", permissionDecisionReason: involved.length ? `content-engine: publishing ${involved.map((a) => a.slug).join(", ")} (hash matches approval). Confirm.` : "content-engine: could not match this call to an approved post. Confirm." } });
}
