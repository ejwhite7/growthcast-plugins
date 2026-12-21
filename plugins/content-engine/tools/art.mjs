#!/usr/bin/env node
// Deterministic art in the user's brand kit: article artwork (1200x675), listing thumbnail (600x338), social card (1200x630).
// The same slug, title and kit always give the same SVG. PNGs need one rasteriser: sharp (an Astro site usually has it) or rsvg-convert. ImageMagick is not supported: its built-in SVG renderer drops clip paths and curves.
//   node tools/art.mjs generate <post> [--only artwork,thumbnail,social]   writes PNGs, then points the post's frontmatter at them
//   node tools/art.mjs svg <post> <artwork|thumbnail|social>               prints the SVG, no rasteriser needed
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import opentypeModule from "./vendor/opentype.mjs";
import { renderBlogSceneSvg, pickMotif } from "./art/scene.mjs";
import { resolveKit } from "./brandkit.mjs";
import { CONFIG_DIR, PLUGIN_ROOT, findProject, loadPost } from "./lib.mjs";

const opentype = opentypeModule.default ?? opentypeModule;
const SIZES = { artwork: [1200, 675], thumbnail: [600, 338], social: [1200, 630] };
const CARD = { margin: 82, panel: { x: 650, y: 140, width: 468, height: 351 }, title: { top: 178, maxWidth: 520, maxHeight: 290, sizes: [56, 52, 48, 44, 40, 36], leading: 1.08 } };

const font = (path) => { const b = readFileSync(path); return opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const outline = (f, text, x, baseline, size, fill) => `<path d="${f.getPath(text, x, baseline, size).toPathData(2)}" fill="${fill}"/>`;

export function wrapTitle(f, title, { maxWidth, maxHeight, sizes, leading }) {
	const words = title.trim().split(/\s+/u);
	for (const size of sizes) {
		const lines = [];
		for (const word of words) {
			const candidate = lines.length ? `${lines.at(-1)} ${word}` : word;
			if (lines.length && f.getAdvanceWidth(candidate, size) <= maxWidth) lines[lines.length - 1] = candidate; else lines.push(word);
		}
		if (lines.every((l) => f.getAdvanceWidth(l, size) <= maxWidth) && lines.length * size * leading <= maxHeight) return { size, lines };
	}
	throw new Error(`The title does not fit the social card; shorten it: ${title}`);
}

export const formatDate = (value, timeZone = "UTC") => new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone }).format(new Date(value));

let clipSeq = 0;
/** Places an SVG document in a box using only <g>, transforms and a clip, because nested <svg x y> is dropped by some renderers. */
function embed(svgText, { x, y, width, height, slice }) {
	const inner = svgText.replace(/<\?xml[\s\S]*?\?>|<!--[\s\S]*?-->|<metadata[\s\S]*?<\/metadata>/gu, "").match(/<svg[^>]*>([\s\S]*)<\/svg>/u)?.[1];
	const box = svgText.match(/viewBox="([^"]+)"/u)?.[1]?.trim().split(/[\s,]+/u).map(Number);
	if (!inner || !box || box.length !== 4 || box.some(Number.isNaN)) throw new Error("An embedded SVG is not readable (it needs a viewBox)");
	const [vx, vy, vw, vh] = box;
	const k = (slice ? Math.max : Math.min)(width / vw, height / vh);
	const tx = x + (width - vw * k) / 2 - vx * k, ty = y + (height - vh * k) / 2 - vy * k;
	const id = `clip${++clipSeq}`;
	return `<clipPath id="${id}"><rect x="${x}" y="${y}" width="${width}" height="${height}"/></clipPath><g clip-path="url(#${id})"><g transform="translate(${tx.toFixed(3)} ${ty.toFixed(3)}) scale(${k.toFixed(6)})">${inner}</g></g>`;
}

export function artSvg(kind, post, kit, { timeZone = "UTC" } = {}) {
	clipSeq = 0; // ids restart on every render so the same input gives byte-identical SVG
	const [width, height] = SIZES[kind];
	const motif = pickMotif(post);
	if (kind !== "social") return renderBlogSceneSvg({ ...post, motif, width, height, colors: kit.colors });
	const bold = font(kit.fonts.display), semi = font(kit.fonts.semibold);
	const { size, lines } = wrapTitle(bold, post.title, CARD.title);
	const ascent = (bold.ascender / bold.unitsPerEm) * size;
	const { colors: c } = kit, m = CARD.margin;
	const scene = embed(renderBlogSceneSvg({ ...post, motif, width: CARD.panel.width, height: CARD.panel.height, colors: c }), { ...CARD.panel, slice: true });
	return [
		`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
		`<rect width="${width}" height="${height}" fill="${c.paper}"/>`,
		embed(readFileSync(kit.logo, "utf8"), { x: m, y: 64, width: 44, height: 44 }),
		outline(bold, kit.wordmark, m + 58, 98, 30, c.ink),
		...lines.map((line, i) => outline(bold, line, m, CARD.title.top + ascent + i * size * CARD.title.leading, size, c.ink)),
		outline(semi, post.author, m, 532, 22, c.ink),
		outline(semi, formatDate(post.publishedAt, timeZone), m, 564, 20, c.muted),
		scene, "</svg>",
	].join("");
}

export function findRasteriser(project) {
	const roots = [process.env.CONTENT_ENGINE_RASTER_FROM, project?.root, process.cwd(), PLUGIN_ROOT].filter(Boolean);
	for (const root of roots) {
		try { const sharp = createRequire(join(root, "noop.js"))("sharp"); return { name: "sharp", run: (svg, w, h) => sharp(Buffer.from(svg)).resize(w, h, { fit: "fill" }).ensureAlpha().png({ compressionLevel: 9 }).toBuffer() }; } catch { /* try the next place */ }
	}
	if (spawnSync("rsvg-convert", ["--version"]).status === 0)
		return { name: "rsvg-convert", run: async (svg, w, h) => { const r = spawnSync("rsvg-convert", ["-w", String(w), "-h", String(h), "-f", "png"], { input: svg, maxBuffer: 64e6 }); if (r.status !== 0) throw new Error(`rsvg-convert failed: ${r.stderr}`); return r.stdout; } };
	return null;
}

/** Sets or adds frontmatter keys without touching any other byte of the file. */
export function setFrontmatter(source, values) {
	const match = source.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/u);
	if (!match) throw new Error("missing frontmatter");
	const lines = match[1].split(/\r?\n/u);
	for (const [key, value] of Object.entries(values)) {
		const line = `${key}: ${JSON.stringify(value)}`;
		const index = lines.findIndex((l) => l.startsWith(`${key}:`));
		if (index >= 0) lines[index] = line;
		else { const anchor = lines.findLastIndex((l) => /^(image|artwork|thumbnail):/u.test(l)); lines.splice(anchor >= 0 ? anchor + 1 : lines.length, 0, line); }
	}
	return `---\n${lines.join("\n")}\n---\n${source.slice(match[0].length)}`;
}

export function artPaths(project, slug) {
	const base = project.config.artPath ?? `${project.config.blogPath}/art`;
	return { base, artwork: `${base}/${slug}-artwork.png`, thumbnail: `${base}/${slug}-thumbnail.png`, image: `${base}/${slug}-social.png` };
}

export function recordManifest(project, slug, entries) {
	const file = join(project.root, CONFIG_DIR, "images", `${slug}.manifest.json`);
	const current = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { schema_version: 1, slug, assets: [] };
	for (const e of entries) { const i = current.assets.findIndex((a) => a.path === e.path); if (i >= 0) current.assets[i] = e; else current.assets.push(e); }
	mkdirSync(dirname(file), { recursive: true });
	writeFileSync(file, `${JSON.stringify(current, null, "\t")}\n`);
}

export async function generateArt(project, postFile, { only = ["artwork", "thumbnail", "social"], rasteriser } = {}) {
	const { kit, errors } = resolveKit(project);
	if (!kit) throw new Error(`Brand kit problems:\n- ${errors.join("\n- ")}`);
	const raster = rasteriser ?? findRasteriser(project);
	if (!raster) throw new Error("No rasteriser found. Install sharp in the project (npm i sharp, which Astro already uses) or install librsvg (brew install librsvg), or set CONTENT_ENGINE_RASTER_FROM to a folder that can resolve sharp.");
	const { article, frontmatter } = loadPost(project, postFile);
	const post = { slug: article.slug, title: frontmatter.title, author: frontmatter.author, publishedAt: frontmatter.publishedAt };
	const paths = artPaths(project, article.slug);
	const dir = join(project.root, project.config.publicDir, paths.base);
	mkdirSync(dir, { recursive: true });
	const written = [];
	for (const kind of only) {
		const [w, h] = SIZES[kind];
		const bytes = await raster.run(artSvg(kind, post, kit, { timeZone: project.config.timezone ?? "UTC" }), w, h);
		const publicPath = kind === "social" ? paths.image : paths[kind];
		writeFileSync(join(project.root, project.config.publicDir, publicPath), bytes);
		written.push({ path: publicPath, width: w, height: h, sha256: createHash("sha256").update(bytes).digest("hex"), source: "deterministic", scene: SIZES[kind] && pickMotif(post), kit: kit.name, kit_files: kit.hashes, rasteriser: raster.name });
	}
	recordManifest(project, article.slug, written);
	const file = join(project.root, project.config.blogDir, `${article.slug}${postFile.endsWith(".mdx") ? ".mdx" : ".md"}`);
	const source = readFileSync(file, "utf8");
	const next = setFrontmatter(source, Object.fromEntries(written.map((w) => [w.path === paths.image ? "image" : w.path === paths.artwork ? "artwork" : "thumbnail", w.path])));
	if (next !== source) writeFileSync(file, next);
	return written;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
	try {
		const [cmd, file, kind] = process.argv.slice(2);
		const project = findProject(process.cwd()) ?? (() => { throw new Error("No .content-engine/config.json found; run ce.mjs init first."); })();
		if (!file) throw new Error("usage: art.mjs <generate|svg> <post> ...");
		if (cmd === "svg") {
			const { kit, errors } = resolveKit(project); if (!kit) throw new Error(errors.join("\n"));
			const { article, frontmatter } = loadPost(project, file);
			console.log(artSvg(kind ?? "social", { slug: article.slug, title: frontmatter.title, author: frontmatter.author, publishedAt: frontmatter.publishedAt }, kit, { timeZone: project.config.timezone ?? "UTC" }));
		} else if (cmd === "generate") {
			const i = process.argv.indexOf("--only");
			const written = await generateArt(project, file, i > 0 ? { only: process.argv[i + 1].split(",") } : {});
			for (const w of written) console.log(`${w.path} ${w.width}x${w.height} ${w.sha256.slice(0, 12)} (${w.rasteriser})`);
		} else throw new Error("usage: art.mjs <generate|svg> <post> ...");
	} catch (error) { console.error(error.message); process.exitCode = 1; }
}
void basename;
