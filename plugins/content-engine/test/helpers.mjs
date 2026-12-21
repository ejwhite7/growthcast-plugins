import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const PLUGIN = new URL("..", import.meta.url).pathname;

/** About 1,300 words of plain, varied prose so the length target is met without tripping style checks. */
export function goodBody() {
	const topics = ["intake", "scoping", "pricing", "handoff", "review", "reporting", "tooling", "staffing", "timing", "ownership", "budget", "signals", "naming", "testing"];
	const paras = topics.map((t, i) => `Start with ${t}. Your team decides who owns it, when it ships, and what counts as done. In week ${i + 1} the owner writes down the one decision that ${t} must support, then checks it against what ${t} actually produced. Short notes beat long decks here, and a named person beats a shared inbox every time. Where the numbers disagree, say so and show both. ${"Keep the trade-off visible so the next person can reverse it. ".repeat(3)}`);
	const body = ["# Plan the quarter with one owner", "", ...paras.flatMap((p) => [p, ""])];
	body.push("[Start a GrowthCast conversation](/?contact=1) when you want a second pair of eyes on the plan.");
	return body.join("\n");
}

export function makeProject({ post, slug = "test-post", frontmatter = {}, extraFiles = {} } = {}) {
	const root = mkdtempSync(join(tmpdir(), "ce-proj-"));
	mkdirSync(join(root, ".content-engine"), { recursive: true });
	mkdirSync(join(root, "src/content/blog"), { recursive: true });
	mkdirSync(join(root, "public"), { recursive: true });
	writeFileSync(join(root, ".content-engine/config.json"), JSON.stringify({ site: "https://example.com", profile: "growthcast", knownUrls: ["/", "/blog"] }));
	const fm = { title: "Plan the quarter with one owner", description: "How to assign one owner to each decision and review it weekly.", publishedAt: "2026-12-01T10:00:00-05:00", author: "EJ White", tags: ["Planning"], ...frontmatter };
	const head = Object.entries(fm).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}: ${typeof v === "string" ? JSON.stringify(v) : JSON.stringify(v)}`).join("\n");
	const file = join(root, `src/content/blog/${slug}.md`);
	writeFileSync(file, `---\n${head}\n---\n${post ?? goodBody()}\n`);
	for (const [name, content] of Object.entries(extraFiles)) { mkdirSync(join(root, name, ".."), { recursive: true }); writeFileSync(join(root, name), content); }
	return { root, file };
}
