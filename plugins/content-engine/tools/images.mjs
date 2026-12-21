#!/usr/bin/env node
// Generated inline illustrations (Google gemini-3-pro-image, pinned by the engine). Flow: outline -> plan -> generate -> insert.
//   outline <post>                         headings and exact section excerpts, for writing concepts
//   plan <post> <concepts.json>            validate concepts with the engine's visual-plan rules and sign the plan
//   generate <post> --count-ok <n>         call the provider; n must equal the number of images (they are billed by Google)
//   insert <post>                          add each image and caption under its heading; the post changes, so approval is voided
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import * as engine from "./engine.mjs";
import { googleApiKey } from "./auth.mjs";
import { recordManifest } from "./art.mjs";
import { resolveKit } from "./brandkit.mjs";
import { CONFIG_DIR, findProject, loadPost } from "./lib.mjs";

const dirFor = (project) => join(project.root, CONFIG_DIR, "images");
const planFile = (project, slug) => join(dirFor(project), `${slug}.plan.json`);

export function outline(article) {
	return engine.articleBodyLocators(article).map((locator) => {
		const lines = article.body.split(/\r?\n/u); const start = lines.findIndex((l) => l.trim() === locator); const text = [];
		for (const l of lines.slice(start + 1)) { if (/^#{2,6}\s+\S/u.test(l.trim())) break; if (l.trim()) text.push(l.trim()); }
		return { body_locator: locator, section_excerpt: text.join(" ") };
	});
}

export function buildPlan(article, concepts) {
	return engine.createVisualPlan(article, concepts);
}

/** The engine's own constraints plus the kit's palette, so images sit with the deterministic art. */
export function promptFor(request, kit) {
	const c = kit?.colors;
	return [
		"Create a contextual editorial illustration that improves comprehension.",
		`Purpose: ${request.purpose}`,
		`Concept: ${request.concept}`,
		c ? `Style: flat, calm editorial illustration. Palette: ground ${c.ink}, line work ${c.paper}, accents ${c.accent} and ${c.accent2}. No gradients.` : "Style: flat, calm editorial illustration.",
		`Brand: ${request.brand}; deterministic seed: ${request.seed}.`,
		"Do not depict charts, dashboards, screenshots, interfaces, measured results, benchmarks, metrics, trademarks, logos, or photorealistic people. Do not add text.",
	].join("\n");
}

export async function generate(project, article, plan, { provider, kit, onProgress = () => {} } = {}) {
	const requests = engine.inlineAssetRequests(article, plan);
	const manifestFile = join(project.root, CONFIG_DIR, "images", `${article.slug}.manifest.json`);
	const existing = existsSync(manifestFile) ? JSON.parse(readFileSync(manifestFile, "utf8")).assets : [];
	const out = [];
	for (const [i, request] of requests.entries()) {
		const publicPath = `${project.config.artPath ?? `${project.config.blogPath}/art`}/${article.slug}-inline-${String(i + 1).padStart(2, "0")}.png`;
		const file = join(project.root, project.config.publicDir, publicPath);
		const prior = existing.find((a) => a.path === publicPath && a.asset_id === request.asset_id);
		if (prior && existsSync(file) && createHash("sha256").update(readFileSync(file)).digest("hex") === prior.sha256) { out.push(prior); onProgress(`reuse ${publicPath}`); continue; }
		const result = await provider.generate(request, promptFor(request, kit));
		mkdirSync(dirname(file), { recursive: true });
		writeFileSync(file, result.bytes);
		out.push({ path: publicPath, asset_id: request.asset_id, width: request.width, height: request.height, sha256: createHash("sha256").update(result.bytes).digest("hex"), source: "gemini", provider: result.provider, model: result.model, prompt_sha256: result.prompt_sha256, body_locator: request.body_locator, alt: request.alt, caption: request.caption, article_sha256: article.content_sha256 });
		onProgress(`generated ${publicPath}`);
	}
	recordManifest(project, article.slug, out);
	return out;
}

/** Inserts `![alt](path)` and an italic caption after the first paragraph under each locator. Idempotent. */
export function insertImages(body, assets) {
	let next = body;
	for (const a of assets) {
		if (next.includes(`](${a.path})`)) continue;
		const lines = next.split("\n");
		const start = lines.findIndex((l) => l.trim() === a.body_locator);
		if (start < 0) throw new Error(`Heading not found for ${a.path}: ${a.body_locator}`);
		let i = start + 1; while (i < lines.length && !lines[i].trim()) i += 1;
		while (i < lines.length && lines[i].trim() && !/^#{1,6}\s/u.test(lines[i])) i += 1;
		lines.splice(i, 0, "", `![${a.alt}](${a.path})`, "", `*${a.caption}*`);
		next = lines.join("\n");
	}
	return next;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
	try {
		const [cmd, file, extra] = process.argv.slice(2);
		const project = findProject(process.cwd()) ?? (() => { throw new Error("No .content-engine/config.json found; run ce.mjs init first."); })();
		if (!file) throw new Error("usage: images.mjs <outline|plan|generate|insert> <post> ...");
		const { article } = loadPost(project, file);
		if (cmd === "outline") console.log(JSON.stringify({ slug: article.slug, article_sha256: article.content_sha256, sections: outline(article) }, null, 2));
		else if (cmd === "plan") {
			const concepts = JSON.parse(readFileSync(extra ?? (() => { throw new Error("usage: images.mjs plan <post> <concepts.json>"); })(), "utf8"));
			const plan = buildPlan(article, concepts);
			mkdirSync(dirFor(project), { recursive: true }); writeFileSync(planFile(project, article.slug), `${JSON.stringify(plan, null, "\t")}\n`);
			console.log(`Plan signed for ${plan.inline.length} image(s): ${CONFIG_DIR}/images/${article.slug}.plan.json`);
		} else if (cmd === "generate") {
			const plan = JSON.parse(readFileSync(planFile(project, article.slug), "utf8"));
			const i = process.argv.indexOf("--count-ok"); const ok = i > 0 ? Number(process.argv[i + 1]) : NaN;
			if (ok !== plan.inline.length) throw new Error(`This plan makes ${plan.inline.length} billed Google image request(s). Tell the user, get a yes, then rerun with --count-ok ${plan.inline.length}.`);
			const key = googleApiKey() ?? (() => { throw new Error("No Google API key. The user runs `node tools/auth.mjs set google` in their own terminal, or sets GOOGLE_API_KEY."); })();
			const { kit } = resolveKit(project);
			const provider = new engine.GoogleImageGenerationProvider({ apiKey: key.key });
			const assets = await generate(project, article, plan, { provider, kit, onProgress: (m) => console.log(m) });
			console.log(JSON.stringify(assets.map(({ path, sha256, alt }) => ({ path, sha256: sha256.slice(0, 12), alt })), null, 2));
		} else if (cmd === "insert") {
			const manifest = JSON.parse(readFileSync(join(dirFor(project), `${article.slug}.manifest.json`), "utf8"));
			const assets = manifest.assets.filter((a) => a.source === "gemini");
			if (!assets.length) throw new Error("No generated images to insert. Run generate first.");
			const path = join(project.root, project.config.blogDir, `${article.slug}${file.endsWith(".mdx") ? ".mdx" : ".md"}`);
			const source = readFileSync(path, "utf8");
			const head = source.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n/u)[0];
			const body = insertImages(source.slice(head.length), assets);
			writeFileSync(path, head + body);
			console.log(`Inserted ${assets.length} image(s). The post changed, so any earlier approval no longer applies.`);
		} else throw new Error("usage: images.mjs <outline|plan|generate|insert> <post> ...");
	} catch (error) { console.error(error.message); process.exitCode = 1; }
}
