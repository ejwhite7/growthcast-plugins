// Shared logic for the CLI and the hooks: project discovery, frontmatter, article building, QA, approvals.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { dirname, join, resolve, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import * as engine from "./engine.mjs";

export const PLUGIN_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const ENGINE_ROOT = join(PLUGIN_ROOT, "engine");
export const CONFIG_DIR = ".content-engine";
const APPROVAL_RULE = "editorial.exact-hash-approval";

/** Walk up from `start` to the nearest folder holding .content-engine/config.json; null when the project never opted in. */
export function findProject(start) {
	let dir = realpathSync(resolve(start));
	for (;;) {
		const file = join(dir, CONFIG_DIR, "config.json");
		if (existsSync(file)) {
			const config = { profile: "growthcast", blogDir: "src/content/blog", publicDir: "public", knownUrls: ["/"], blogPath: "/blog", ...JSON.parse(readFileSync(file, "utf8")) };
			if (!/^https?:\/\//u.test(config.site ?? "")) throw new Error(`${file}: "site" must be an absolute URL such as https://example.com`);
			return { root: dir, config };
		}
		const parent = dirname(dir);
		if (parent === dir) return null;
		dir = parent;
	}
}

const real = (project, file) => { const p = resolve(project.root, file); return existsSync(p) ? realpathSync(p) : p; };

export function isPostPath(project, file) {
	const rel = relative(project.root, real(project, file));
	return !rel.startsWith("..") && rel.split(sep).join("/").startsWith(`${project.config.blogDir}/`) && /\.mdx?$/u.test(rel);
}

function parseScalar(value) {
	const t = value.trim();
	if (t.startsWith("[") || t.startsWith("{")) return JSON.parse(t);
	if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) return t.startsWith('"') ? JSON.parse(t) : t.slice(1, -1);
	if (t === "true") return true;
	if (t === "false") return false;
	return t;
}

/** Astro frontmatter limited to single-line scalars and JSON arrays, the subset the GrowthCast blog adapter accepts. */
export function parseMarkdown(source, name = "post") {
	const match = source.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/u);
	if (!match) throw new Error(`${name}: missing frontmatter block`);
	const frontmatter = {};
	for (const line of match[1].split(/\r?\n/u)) {
		if (!line.trim()) continue;
		const pair = line.match(/^([A-Za-z]\w*):\s*(.*)$/u);
		if (!pair) throw new Error(`${name}: unsupported frontmatter line ${JSON.stringify(line)} (single-line values and JSON arrays only)`);
		frontmatter[pair[1]] = parseScalar(pair[2]);
	}
	return { frontmatter, body: match[2].trim() };
}

const iso = (value, label) => {
	const d = new Date(value);
	if (!value || Number.isNaN(d.valueOf())) throw new Error(`${label} is missing or not a date`);
	return d.toISOString();
};

/** Head fields the page needs for its title, description, canonical, byline, dates and images. */
export function checkFrontmatter(project, frontmatter) {
	const errors = [];
	const add = (field, message) => errors.push({ field, message });
	const { title, description, author, publishedAt, tags } = frontmatter;
	if (typeof title !== "string" || !title) add("title", "title is required");
	else {
		if ([...title].length > 60) add("title", `title is ${[...title].length} characters; the limit is 60`);
		if (/[:\uFF1A\uFE55\u2236]/u.test(title)) add("title", "title must not use a colon-joined two-part headline");
	}
	if (typeof description !== "string" || !description) add("description", "description is required");
	else if ([...description].length > 320) add("description", "description is over 320 characters");
	if (typeof author !== "string" || !author) add("author", "a named author is required");
	if (Number.isNaN(new Date(publishedAt).valueOf())) add("publishedAt", "publishedAt must be a valid date");
	if (frontmatter.updatedAt !== undefined && Number.isNaN(new Date(frontmatter.updatedAt).valueOf())) add("updatedAt", "updatedAt must be a valid date");
	if (tags !== undefined && !(Array.isArray(tags) && tags.every((t) => typeof t === "string"))) add("tags", "tags must be a JSON array of strings");
	for (const key of ["image", "artwork", "thumbnail"]) {
		const value = frontmatter[key];
		if (value === undefined) continue;
		if (typeof value !== "string" || !value.startsWith("/")) add(key, `${key} must be a site-relative path starting with /`);
		else if (!existsSync(join(project.root, project.config.publicDir, value))) add(key, `${key} points to ${value}, which is not in ${project.config.publicDir}/`);
	}
	return errors;
}

function listPosts(project) {
	const dir = join(project.root, project.config.blogDir);
	return existsSync(dir) ? readdirSync(dir).filter((f) => /\.mdx?$/u.test(f)).sort() : [];
}

function readApproval(project, slug) {
	const file = join(project.root, CONFIG_DIR, "approvals", `${slug}.json`);
	return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
}

export function loadPost(project, file) {
	const path = real(project, file);
	const name = relative(project.root, path);
	const slug = path.split(sep).at(-1).replace(/\.mdx?$/u, "");
	const { frontmatter, body } = parseMarkdown(readFileSync(path, "utf8"), name);
	const base = project.config.site.replace(/\/$/u, "");
	const crawled = existsSync(join(project.root, CONFIG_DIR, "site", "pages.json")) ? JSON.parse(readFileSync(join(project.root, CONFIG_DIR, "site", "pages.json"), "utf8")).pages.filter((p) => p.status === 200).map((p) => p.path) : [];
	const known = new Set([...project.config.knownUrls, ...crawled, ...listPosts(project).map((f) => `${project.config.blogPath}/${f.replace(/\.mdx?$/u, "")}`)]);
	const links = [...body.matchAll(/\[([^\n[]+)\]\((\/[^)\s]+)\)/gu)].map((m) => ({ anchor: m[1], url: m[2], inventory_verified: known.has(m[2].split(/[?#]/u)[0].replace(/\/$/u, "") || "/") }));
	const published = iso(frontmatter.publishedAt, "publishedAt");
	const approval = readApproval(project, slug);
	const article = {
		schema_version: 1, content_id: slug, brief_id: slug, brand: project.config.profile, profile_version: "1.0.0", policy_versions: { "universal-editorial": "1.0.0", evidence: "1.0.0", "search-discoverability": "1.0.0" },
		title: frontmatter.title ?? "", description: frontmatter.description ?? "", slug, canonical_url: `${base}${project.config.blogPath}/${slug}`, body,
		author: frontmatter.author ?? "", published_at: published, modified_at: iso(frontmatter.updatedAt ?? frontmatter.publishedAt, "updatedAt"),
		claims: [], internal_links: links, media_requirements: [], qa_report_path: `${CONFIG_DIR}/reports/${slug}.json`, approval, content_sha256: "",
	};
	article.content_sha256 = engine.canonicalArticleHash(article);
	return { article, frontmatter, name };
}

function profileFindings(profile, article) {
	const findings = [];
	const add = (rule_id, message, excerpt) => findings.push({ rule_id, message, excerpt });
	const banned = profile.voice?.prohibited ?? [];
	if (banned.includes("em dash") && article.body.includes("\u2014")) add("profile.no-em-dash", "Body contains an em dash.", "\u2014");
	if (banned.includes("double hyphen") && article.body.includes("--")) add("profile.no-double-hyphen", "Body contains a double hyphen.", "--");
	if (banned.includes("stock transitions"))
		for (const p of ["furthermore", "moreover", "in addition", "it is worth noting", "in conclusion", "to summarize", "it is important to note", "this approach enables"])
			if (article.body.toLowerCase().includes(p)) add("profile.no-stock-transition", `Body contains stock phrase "${p}".`, p);
	if (profile.cta?.required) {
		const last = article.body.trim().split(/\n\s*\n/u).at(-1) ?? "";
		const ok = (profile.cta.allowed_destinations ?? []).some((d) => last.includes(`](${d})`));
		if (!ok) add("profile.cta", `The final paragraph must link an approved destination: ${(profile.cta.allowed_destinations ?? []).join(", ")}.`, last.slice(0, 240));
	}
	for (const l of article.internal_links) if (!l.inventory_verified) add("search.internal-link-inventory", `Internal link is not in the site inventory: ${l.url}`, l.anchor);
	return findings;
}

const pngSize = (bytes) => (bytes.length > 24 && bytes.readUInt32BE(0) === 0x89504e47 ? { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) } : null);

/** Body images need real alt text and an existing file; generated files must still match the manifest; the social image needs a link-preview shape. */
function imageFindings(project, article, frontmatter) {
	const findings = [];
	const add = (rule_id, message, excerpt) => findings.push({ rule_id, message, excerpt, class: "hard" });
	const manifestFile = join(project.root, CONFIG_DIR, "images", `${article.slug}.manifest.json`);
	const assets = existsSync(manifestFile) ? JSON.parse(readFileSync(manifestFile, "utf8")).assets : [];
	for (const m of article.body.matchAll(/!\[([^\]]*)\]\(([^)\s]+)[^)]*\)/gu)) {
		const [, alt, src] = m;
		if (alt.trim().length < 8 || /\.(avif|gif|jpe?g|png|svg|webp)\b/iu.test(alt)) add("images.alt", "Image alt text must describe the image in at least 8 characters, not name a file.", src);
		if (src.startsWith("/")) {
			const file = join(project.root, project.config.publicDir, src);
			if (!existsSync(file)) { add("images.missing", `Image file is not in ${project.config.publicDir}/.`, src); continue; }
			const known = assets.find((a) => a.path === src);
			if (known && createHash("sha256").update(readFileSync(file)).digest("hex") !== known.sha256) add("images.manifest-hash", "Image bytes differ from the recorded manifest (it was replaced or edited); regenerate it or re-record it.", src);
		} else if (!/^https:\/\//u.test(src)) add("images.source", "Image sources must be site paths or https URLs.", src);
	}
	if (typeof frontmatter.image === "string" && frontmatter.image.startsWith("/")) {
		const file = join(project.root, project.config.publicDir, frontmatter.image);
		const size = existsSync(file) ? pngSize(readFileSync(file)) : null;
		if (size && (size.width < 1200 || Math.abs(size.width / size.height - 1.91) > 0.06)) add("images.social-size", `The social image is ${size.width}x${size.height}; link previews want about 1.91:1 and at least 1200 wide.`, frontmatter.image);
	}
	return findings;
}

/** Full check of one post. `blocking` excludes the approval rule, which is expected to fail until a human approves. */
export async function checkPost(project, file) {
	const { article, frontmatter, name } = loadPost(project, file);
	const head = checkFrontmatter(project, frontmatter);
	const { profiles } = await engine.loadConfiguration(ENGINE_ROOT);
	const profile = profiles[project.config.profile];
	if (!profile) throw new Error(`Unknown profile "${project.config.profile}". Available: ${Object.keys(profiles).join(", ")}`);
	const evidenceFile = join(project.root, CONFIG_DIR, "evidence", `${article.slug}.json`);
	const ledger = existsSync(evidenceFile) ? JSON.parse(readFileSync(evidenceFile, "utf8")) : { schema_version: 1, brief_id: article.slug, records: [] };
	const report = engine.createQaReport(article, ledger, profile, { generatedAt: new Date().toISOString() });
	const local = [...profileFindings(profile, article), ...imageFindings(project, article, frontmatter)];
	const shared = report.findings.filter((f) => f.rule_id !== APPROVAL_RULE);
	const blocking = [...shared.filter((f) => f.class !== "advisory"), ...local];
	const advisories = shared.filter((f) => f.class === "advisory");
	return { name, article, head, blocking, advisories, approved: article.approval?.content_sha256 === article.content_sha256, report };
}

export function renderFindings(result) {
	const lines = [];
	for (const e of result.head) lines.push(`frontmatter ${e.field}: ${e.message}`);
	for (const f of result.blocking) lines.push(`${f.rule_id}: ${f.message}${f.excerpt ? ` [${String(f.excerpt).slice(0, 80)}]` : ""}`);
	return lines;
}

export function writeApproval(project, slug, hash, by) {
	return { path: join(project.root, CONFIG_DIR, "approvals", `${slug}.json`), body: { status: "approved", approved_by: by, approved_at: new Date().toISOString(), content_sha256: hash } };
}

export { listPosts, statSync };
