#!/usr/bin/env node
// content-engine CLI: init | qa <post> | hash <post> | approve <post> --by <name>
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { CONFIG_DIR, checkPost, findProject, renderFindings, writeApproval } from "./lib.mjs";

const [cmd, target, ...rest] = process.argv.slice(2);
const flag = (name) => { const i = rest.indexOf(`--${name}`); return i >= 0 ? rest[i + 1] : undefined; };
const fail = (msg) => { console.error(msg); process.exit(1); };

try {
	if (cmd === "init") {
		const site = target ?? fail("usage: ce.mjs init <https://site> [--profile growthcast] [--blog-dir src/content/blog]");
		const dir = join(process.cwd(), CONFIG_DIR);
		if (existsSync(join(dir, "config.json"))) fail(`${CONFIG_DIR}/config.json already exists`);
		mkdirSync(dir, { recursive: true });
		writeFileSync(join(dir, "config.json"), `${JSON.stringify({ site, profile: flag("profile") ?? "growthcast", blogDir: flag("blog-dir") ?? "src/content/blog", publicDir: "public", blogPath: "/blog", knownUrls: ["/", "/blog"] }, null, "\t")}\n`);
		console.log(`Wrote ${CONFIG_DIR}/config.json. Add the site's real internal routes to knownUrls.`);
	} else if (cmd === "qa" || cmd === "hash" || cmd === "approve") {
		const project = findProject(process.cwd()) ?? fail("No .content-engine/config.json found; run `ce.mjs init <site>` first.");
		const result = await checkPost(project, target ?? fail(`usage: ce.mjs ${cmd} <post file>`));
		if (cmd === "hash") console.log(result.article.content_sha256);
		else if (cmd === "qa") {
			const lines = renderFindings(result);
			if (process.argv.includes("--json")) console.log(JSON.stringify({ file: result.name, content_sha256: result.article.content_sha256, approved: result.approved, head: result.head, blocking: result.blocking, advisories: result.advisories }, null, 2));
			else {
				console.log(`${result.name}\nsha256 ${result.article.content_sha256}\napproved: ${result.approved}`);
				console.log(lines.length ? `\nBlocking (${lines.length}):\n- ${lines.join("\n- ")}` : "\nNo blocking findings.");
				if (result.advisories.length) console.log(`\nAdvisories (${result.advisories.length}):\n- ${result.advisories.map((f) => `${f.rule_id}: ${f.message}`).join("\n- ")}`);
			}
			process.exitCode = lines.length ? 1 : 0;
		} else {
			const by = flag("by") ?? fail("approve needs --by <accountable human name>");
			const lines = renderFindings(result);
			if (lines.length) fail(`Refusing to approve: ${lines.length} blocking finding(s). Run qa first.`);
			const { path, body } = writeApproval(project, result.article.slug, result.article.content_sha256, by);
			mkdirSync(dirname(path), { recursive: true });
			writeFileSync(path, `${JSON.stringify(body, null, "\t")}\n`);
			console.log(`Approved ${result.article.slug} at ${body.content_sha256.slice(0, 12)} by ${by}. Any edit invalidates this approval.`);
		}
	} else fail("usage: ce.mjs <init|qa|hash|approve> ...");
} catch (error) {
	fail(error.message);
}
