import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PLUGIN, goodBody, makeProject } from "./helpers.mjs";
import { attest, contrast, resolveKit } from "../tools/brandkit.mjs";
import { artSvg, findRasteriser, generateArt, setFrontmatter } from "../tools/art.mjs";
import { buildPlan, generate, insertImages, outline, promptFor } from "../tools/images.mjs";
import { findProject, loadPost } from "../tools/lib.mjs";

const ENGINE_ASSETS = join(PLUGIN, "engine/visual-assets/growthcast");
const run = (script, cwd, ...args) => spawnSync(process.execPath, [join(PLUGIN, "tools", script), ...args], { cwd, encoding: "utf8" });

function projectWithKit(kitOverrides = {}, { attested = true } = {}) {
	const p = makeProject({ extraFiles: { ".content-engine/brand/logo.svg": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#0a7"/></svg>' } });
	const config = JSON.parse(readFileSync(join(p.root, ".content-engine/config.json"), "utf8"));
	writeFileSync(join(p.root, ".content-engine/config.json"), JSON.stringify({ ...config, profile: "growthcast", brandKit: "acme" }));
	mkdirSync(join(p.root, ".content-engine/brand/fonts"), { recursive: true });
	copyFileSync(join(ENGINE_ASSETS, "fonts/manrope-700.ttf"), join(p.root, ".content-engine/brand/fonts/Bold.ttf"));
	copyFileSync(join(ENGINE_ASSETS, "fonts/manrope-600.ttf"), join(p.root, ".content-engine/brand/fonts/Semi.ttf"));
	const kit = { name: "Acme", wordmark: "Acme", colors: { paper: "#fbfaf7", ink: "#101820", muted: "#4a5560", accent: "#00a86b", accent2: "#3355ff" }, fonts: { display: "fonts/Bold.ttf", semibold: "fonts/Semi.ttf" }, logo: "logo.svg", ...kitOverrides };
	writeFileSync(join(p.root, ".content-engine/brand/kit.json"), JSON.stringify(kit));
	const project = findProject(p.root);
	if (attested) attest(project, "Owner Person");
	return { ...p, project };
}

test("brand kit: the built-in GrowthCast kit verifies against its recorded rights hashes", () => {
	const { project } = { project: findProject(makeProject().root) };
	const { kit, errors } = resolveKit(project);
	assert.deepEqual(errors, []); assert.equal(kit.name, "GrowthCast"); assert.equal(kit.builtin, true);
});

test("brand kit: a user kit needs the owner's attestation, and any changed file voids it", () => {
	const unattested = projectWithKit({}, { attested: false });
	assert.match(resolveKit(unattested.project).errors.join(), /attestation is missing/);
	const ok = projectWithKit();
	assert.deepEqual(resolveKit(ok.project).errors, []);
	writeFileSync(join(ok.root, ".content-engine/brand/logo.svg"), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="9" height="9"/></svg>');
	assert.match(resolveKit(ok.project).errors.join(), /logo\.svg changed since the attestation/);
});

test("brand kit: contrast, colours, fonts and unsafe SVG are rejected", () => {
	assert.match(resolveKit(projectWithKit({ colors: { paper: "#fbfaf7", ink: "#d0d0d0", muted: "#4a5560", accent: "#00a86b", accent2: "#3355ff" } }, { attested: false }).project).errors.join(), /ink on paper/);
	assert.match(resolveKit(projectWithKit({ colors: { paper: "red", ink: "#101820", muted: "#4a5560", accent: "#00a86b", accent2: "#3355ff" } }, { attested: false }).project).errors.join(), /colors\.paper/);
	const bad = projectWithKit({}, { attested: false });
	writeFileSync(join(bad.root, ".content-engine/brand/logo.svg"), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><script>alert(1)</script></svg>');
	assert.match(resolveKit(bad.project).errors.join(), /script/);
	writeFileSync(join(bad.root, ".content-engine/brand/logo.svg"), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><image href="https://evil.test/x.png"/></svg>');
	assert.match(resolveKit(bad.project).errors.join(), /external resource/);
	writeFileSync(join(bad.root, ".content-engine/brand/fonts/Bold.ttf"), "not a font");
	assert.match(resolveKit(bad.project).errors.join(), /not a readable font/);
	assert.ok(contrast("#000000", "#ffffff") > 20);
});

test("art: deterministic, uses the kit's colours and logo, title and wordmark are outlines", () => {
	const { project, file } = projectWithKit();
	const { kit } = resolveKit(project);
	const { article, frontmatter } = loadPost(project, file);
	const post = { slug: article.slug, title: frontmatter.title, author: frontmatter.author, publishedAt: frontmatter.publishedAt };
	const a = artSvg("social", post, kit), b = artSvg("social", post, kit);
	assert.equal(a, b, "same input, same SVG");
	for (const hex of ["#fbfaf7", "#101820", "#00a86b", "#3355ff"]) assert.ok(a.includes(hex), hex);
	assert.ok(!a.includes("<text"), "type is drawn as paths, so no font is needed to render");
	assert.ok(!/<svg[^>]*\sx="/u.test(a.replace(/^<svg[^>]*>/u, "")), "no nested <svg x y>, which some renderers drop");
	assert.match(artSvg("artwork", post, kit), /width="1200" height="675"/);
	assert.match(artSvg("thumbnail", post, kit), /width="600" height="338"/);
	assert.throws(() => artSvg("social", { ...post, title: "word ".repeat(80) }, kit), /does not fit/);
});

test("setFrontmatter changes only the keys it is given", () => {
	const src = '---\ntitle: "T"\nimage: "/old.png"\nauthor: "A"\n---\n# T\n\nBody\n';
	assert.equal(setFrontmatter(src, { image: "/new.png", artwork: "/a.png" }), '---\ntitle: "T"\nimage: "/new.png"\nartwork: "/a.png"\nauthor: "A"\n---\n# T\n\nBody\n');
});

test("art: generateArt writes PNGs with a rasteriser, records a manifest and sets frontmatter", async (t) => {
	const { project, root, file } = projectWithKit();
	const raster = findRasteriser(project) ?? (existsSync("/Users/ejwhite/Code/elanor/node_modules/sharp") ? (process.env.CONTENT_ENGINE_RASTER_FROM = "/Users/ejwhite/Code/elanor", findRasteriser(project)) : null);
	if (!raster) return t.skip("no sharp or rsvg-convert available");
	const written = await generateArt(project, file, { rasteriser: raster });
	assert.deepEqual(written.map((w) => w.path).sort(), ["/blog/art/test-post-artwork.png", "/blog/art/test-post-social.png", "/blog/art/test-post-thumbnail.png"]);
	for (const w of written) assert.ok(existsSync(join(root, "public", w.path)));
	const fm = readFileSync(file, "utf8").split("---")[1];
	assert.match(fm, /image: "\/blog\/art\/test-post-social\.png"/);
	const manifest = JSON.parse(readFileSync(join(root, ".content-engine/images/test-post.manifest.json"), "utf8"));
	assert.equal(manifest.assets.length, 3); assert.equal(manifest.assets[0].kit, "Acme");
});

const SECTION = "## Review each owner decision\n\nYour team reviews each owner decision weekly at the planning desk, and one owner marks the open item.\n\n## Next steps\n\nWrite it down.\n";
const concept = () => ({ body_locator: "## Review each owner decision", section_excerpt: "Your team reviews each owner decision weekly at the planning desk, and one owner marks the open item.", purpose: "Show who reviews a decision and when", concept: "An operator at a planning desk reviews each owner decision card and marks one open item for weekly follow-up", alt: "Operator at a planning desk reviewing owner decision cards", caption: "One operator reviews each owner decision at the planning desk." });

test("images: the engine's plan rules run, the generation needs a matching count, files are hashed, and insert is idempotent", async () => {
	const { project, root, file } = projectWithKit({}, { attested: true });
	writeFileSync(file, readFileSync(file, "utf8").replace(/\n# [^\n]*\n[\s\S]*$/u, `\n# Plan the quarter with one owner\n\nIntro paragraph.\n\n${SECTION}\n[Start a GrowthCast conversation](/?contact=1)\n`));
	const { article } = loadPost(project, file);
	assert.equal(outline(article)[0].body_locator, "## Review each owner decision");
	assert.throws(() => buildPlan(article, [{ ...concept(), concept: "abstract geometric shapes floating" }]), /generic abstract|recognizable/);
	const plan = buildPlan(article, [concept()]);
	const calls = [];
	const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(60, 1)]);
	const provider = { provider: "google", model: "gemini-3-pro-image", generate: async (req, prompt) => { calls.push(prompt); return { bytes: png, mime_type: "image/png", provider: "google", model: "gemini-3-pro-image", prompt_sha256: "a".repeat(64), retry_count: 0 }; } };
	const { kit } = resolveKit(project);
	const assets = await generate(project, article, plan, { provider, kit });
	assert.equal(assets.length, 1); assert.match(calls[0], /Palette: ground #101820/); assert.match(calls[0], /Do not add text/);
	await generate(project, article, plan, { provider, kit });
	assert.equal(calls.length, 1, "a rerun reuses the verified file instead of paying again");
	assert.ok(existsSync(join(root, "public", assets[0].path)));
	const once = insertImages(article.body, assets), twice = insertImages(once, assets);
	assert.equal(once, twice);
	assert.match(once, /Intro paragraph\.[\s\S]*## Review each owner decision[\s\S]*\.\n\n!\[Operator at a planning desk[^\]]*\]\(\/blog\/art\/test-post-inline-01\.png\)\n\n\*One operator/);
	assert.match(promptFor({ purpose: "p", concept: "c", brand: "b", seed: "s" }, null), /Do not depict charts/);
});

test("images CLI: generate refuses without the exact billed-image count, and without a key", () => {
	const { root, file, project } = projectWithKit();
	writeFileSync(file, readFileSync(file, "utf8").replace(/\n# [^\n]*\n[\s\S]*$/u, `\n# Plan the quarter with one owner\n\nIntro.\n\n${SECTION}\n[Start a GrowthCast conversation](/?contact=1)\n`));
	const { article } = loadPost(project, file);
	mkdirSync(join(root, ".content-engine/images"), { recursive: true });
	writeFileSync(join(root, ".content-engine/images/test-post.plan.json"), JSON.stringify(buildPlan(article, [concept()])));
	const env = { ...process.env, GOOGLE_API_KEY: "", HOME: root };
	const r1 = spawnSync(process.execPath, [join(PLUGIN, "tools/images.mjs"), "generate", file], { cwd: root, encoding: "utf8", env });
	assert.equal(r1.status, 1); assert.match(r1.stderr, /1 billed Google image request.*--count-ok 1/);
	const r2 = spawnSync(process.execPath, [join(PLUGIN, "tools/images.mjs"), "generate", file, "--count-ok", "1"], { cwd: root, encoding: "utf8", env });
	assert.equal(r2.status, 1); assert.match(r2.stderr, /No Google API key|set google/);
});

test("QA: body images need real alt text and files, generated bytes must match the manifest, and the social image keeps a preview shape", () => {
	const { root, file } = makeProject({ post: goodBody().replace("Short notes", "![](/blog/art/gone.png)\n\n![photo.png](/blog/art/gone.png)\n\nShort notes") });
	const r = run("ce.mjs", root, "qa", file);
	assert.equal(r.status, 1);
	assert.match(r.stdout, /images\.alt/); assert.match(r.stdout, /images\.missing/);
	// A swapped file is caught by the manifest hash.
	const m = makeProject({ post: goodBody().replace("Short notes", "![An owner reviewing a decision](/art/x.png)\n\nShort notes"), extraFiles: { "public/art/x.png": "swapped", ".content-engine/images/test-post.manifest.json": JSON.stringify({ assets: [{ path: "/art/x.png", sha256: "0".repeat(64) }] }) } });
	assert.match(run("ce.mjs", m.root, "qa", m.file).stdout, /images\.manifest-hash/);
	// A square social image fails.
	const png = Buffer.alloc(40); png.writeUInt32BE(0x89504e47, 0); png.writeUInt32BE(1200, 16); png.writeUInt32BE(1200, 20);
	const s = makeProject({ frontmatter: { image: "/s.png" } });
	writeFileSync(join(s.root, "public/s.png"), png);
	assert.match(run("ce.mjs", s.root, "qa", s.file).stdout, /images\.social-size/);
});
