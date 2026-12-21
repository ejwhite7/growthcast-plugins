// Git-backed sites (Astro and similar). The post already lives in the repo: draft sets `draft: true`, live sets `draft: false`
// and commits the post and its images. It never pushes unless asked with --push, and it can't schedule (that would change publishedAt).
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setFrontmatter } from "../art.mjs";
export const name = "git";
export const modes = ["draft", "live"];
export const needs = "the project folder to be a git repository";

export async function push(ctx, { post, mode, flags }) {
	const git = (...a) => execFileSync("git", a, { cwd: ctx.project.root, encoding: "utf8" });
	try { git("rev-parse", "--is-inside-work-tree"); } catch { throw new Error(`git adapter ${needs}`); }
	const file = join(ctx.project.root, ctx.project.config.blogDir, post.file);
	const src = readFileSync(file, "utf8");
	const next = setFrontmatter(src, { draft: mode !== "live" });
	if (next !== src) writeFileSync(file, next);
	if (mode !== "live") return { remote_id: post.slug, url: null, status: "draft (local file)" };
	const media = [post.image, post.artwork, post.thumbnail, ...post.bodyImages].filter((p) => typeof p === "string" && p.startsWith("/") && existsSync(join(ctx.project.root, ctx.project.config.publicDir, p))).map((p) => join(ctx.project.config.publicDir, p));
	git("add", "--", join(ctx.project.config.blogDir, post.file), ...media);
	git("commit", "-m", `Publish: ${post.title}`, "--", join(ctx.project.config.blogDir, post.file), ...media);
	if (flags.push) git("push");
	return { remote_id: post.slug, url: null, status: flags.push ? "committed and pushed" : "committed (not pushed)" };
}
