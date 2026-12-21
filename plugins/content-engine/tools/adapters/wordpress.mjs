// WordPress REST API. Credential: "username:application password" (Users > Profile > Application Passwords).
import { b64, call, mimeOf, origin } from "./util.mjs";
export const name = "wordpress";
export const modes = ["draft", "live", "schedule"];
export const needs = "config.cms.wordpress.site (https URL) and a credential `username:application-password`";

export async function push(ctx, { post, html, mode, at, state, uploads }) {
	const base = `${origin(ctx.config.site, "cms.wordpress.site")}/wp-json/wp/v2`;
	const headers = { authorization: `Basic ${b64(ctx.credential)}` };
	const media = async (file) => {
		const data = await call(ctx, "POST", `${base}/media`, { headers: { ...headers, "content-disposition": `attachment; filename="${file.name}"`, "content-type": mimeOf(file.name) }, body: file.bytes });
		return { id: data.id, url: data.source_url };
	};
	const urls = {};
	for (const f of uploads) urls[f.path] = await media(f);
	let body = html;
	for (const [p, m] of Object.entries(urls)) body = body.split(`"${p}"`).join(`"${m.url}"`);
	const tagIds = [];
	for (const t of post.tags) {
		const found = await call(ctx, "GET", `${base}/tags?search=${encodeURIComponent(t)}&per_page=20`, { headers });
		const hit = found.find?.((x) => x.name.toLowerCase() === t.toLowerCase()) ?? (await call(ctx, "POST", `${base}/tags`, { headers, json: { name: t } }));
		tagIds.push(hit.id);
	}
	const payload = { title: post.title, content: body, slug: post.slug, excerpt: post.description, tags: tagIds, status: mode === "live" ? "publish" : mode === "schedule" ? "future" : "draft" };
	if (mode === "schedule") payload.date = at;
	const feature = urls[post.image];
	if (feature) payload.featured_media = feature.id;
	const data = await call(ctx, "POST", state?.remote_id ? `${base}/posts/${state.remote_id}` : `${base}/posts`, { headers, json: payload });
	return { remote_id: String(data.id), url: data.link, status: data.status };
}
