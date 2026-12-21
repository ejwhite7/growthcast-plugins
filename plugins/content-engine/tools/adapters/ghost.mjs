// Ghost Admin API. Credential: the Admin API key "id:secret" from Settings > Integrations.
import { createHmac } from "node:crypto";
import { call, mimeOf, origin } from "./util.mjs";
export const name = "ghost";
export const modes = ["draft", "live", "schedule"];
export const needs = "config.cms.ghost.url (https URL) and a credential `id:secret` (Admin API key)";

const b64u = (b) => Buffer.from(b).toString("base64url");
export function ghostToken(key, now = Math.floor(Date.now() / 1000)) {
	const [id, secret] = key.split(":");
	if (!id || !secret) throw new Error("Ghost credential must be `id:secret`");
	const head = b64u(JSON.stringify({ alg: "HS256", kid: id, typ: "JWT" })), body = b64u(JSON.stringify({ iat: now, exp: now + 300, aud: "/admin/" }));
	return `${head}.${body}.${createHmac("sha256", Buffer.from(secret, "hex")).update(`${head}.${body}`).digest("base64url")}`;
}

export async function push(ctx, { post, html, mode, at, state, uploads }) {
	const base = `${origin(ctx.config.url, "cms.ghost.url")}/ghost/api/admin`;
	const headers = { authorization: `Ghost ${ghostToken(ctx.credential)}`, "accept-version": "v5.0" };
	const urls = {};
	for (const f of uploads) {
		const form = new FormData();
		form.append("file", new Blob([f.bytes], { type: mimeOf(f.name) }), f.name);
		form.append("purpose", "image");
		urls[f.path] = (await call(ctx, "POST", `${base}/images/upload/`, { headers, body: form })).images[0].url;
	}
	let body = html;
	for (const [p, u] of Object.entries(urls)) body = body.split(`"${p}"`).join(`"${u}"`);
	const doc = { title: post.title, html: body, slug: post.slug, custom_excerpt: post.description.slice(0, 300), meta_description: post.description, feature_image: urls[post.image] ?? null, tags: post.tags.map((name) => ({ name })), status: mode === "live" ? "published" : mode === "schedule" ? "scheduled" : "draft" };
	if (mode === "schedule") doc.published_at = at;
	const url = state?.remote_id ? `${base}/posts/${state.remote_id}/?source=html` : `${base}/posts/?source=html`;
	if (state?.remote_id) doc.updated_at = state.updated_at;
	const data = (await call(ctx, state?.remote_id ? "PUT" : "POST", url, { headers, json: { posts: [doc] } })).posts[0];
	return { remote_id: data.id, url: data.url, status: data.status, updated_at: data.updated_at };
}
