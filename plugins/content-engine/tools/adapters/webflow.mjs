// Webflow CMS (Data API v2). Credential: a site token with CMS:write. Field slugs come from config because every collection differs.
import { call } from "./util.mjs";
export const name = "webflow";
export const modes = ["draft", "live"];
export const needs = "config.cms.webflow.collectionId and fields {name, slug, body, description?, image?} (your collection's field slugs), plus a CMS:write token";
const API = "https://api.webflow.com/v2";

export async function push(ctx, { post, html, mode, state, siteUrl }) {
	const { collectionId, fields } = ctx.config;
	if (!collectionId || !fields?.name || !fields?.slug || !fields?.body) throw new Error(`webflow needs ${needs}`);
	const headers = { authorization: `Bearer ${ctx.credential}`, accept: "application/json" };
	const fieldData = { [fields.name]: post.title, [fields.slug]: post.slug, [fields.body]: html };
	if (fields.description) fieldData[fields.description] = post.description;
	if (fields.image && post.image) fieldData[fields.image] = { url: `${siteUrl}${post.image}` };
	const live = mode === "live";
	let data;
	if (state?.remote_id) data = await call(ctx, "PATCH", `${API}/collections/${collectionId}/items/${state.remote_id}${live ? "/live" : ""}`, { headers, json: { isDraft: !live, fieldData } });
	else data = await call(ctx, "POST", `${API}/collections/${collectionId}/items${live ? "/live" : ""}`, { headers, json: { isDraft: !live, fieldData } });
	const item = data.item ?? data;
	return { remote_id: item.id, url: ctx.config.siteUrl ? `${ctx.config.siteUrl}/${ctx.config.pathPrefix ?? "blog"}/${post.slug}` : null, status: live ? "live" : "draft" };
}
