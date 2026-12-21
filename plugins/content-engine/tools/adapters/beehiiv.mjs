// beehiiv API v2, create post. beehiiv has no draft mode on this endpoint: a post without scheduled_at publishes immediately,
// and a published post can email subscribers. So drafts are refused, and live or schedule needs an explicit acknowledgement.
// Availability of the create-post endpoint depends on the beehiiv plan.
import { call } from "./util.mjs";
export const name = "beehiiv";
export const modes = ["live", "schedule"];
export const needs = "config.cms.beehiiv.publicationId (pub_...), a beehiiv API key, and --emails-subscribers to acknowledge the post may email subscribers";

export async function push(ctx, { post, html, mode, at, state, siteUrl, flags }) {
	if (state?.remote_id) throw new Error("beehiiv's API can't edit a post that exists. Edit it in beehiiv, or publish under a new slug.");
	if (!flags.emailsSubscribers) throw new Error("beehiiv publishes to the audience, possibly by email. Re-run with --emails-subscribers after the user confirms that.");
	const pub = ctx.config.publicationId;
	if (!/^pub_/u.test(pub ?? "")) throw new Error(`beehiiv needs ${needs}`);
	const body = { title: post.title, subtitle: post.description.slice(0, 250), body_content: html, content_tags: post.tags, web_settings: { slug: post.slug }, seo_settings: { default_description: post.description, default_title: post.title } };
	if (post.image) body.thumbnail_image_url = `${siteUrl}${post.image}`;
	if (mode === "schedule") body.scheduled_at = at;
	const data = (await call(ctx, "POST", `https://api.beehiiv.com/v2/publications/${pub}/posts`, { headers: { authorization: `Bearer ${ctx.credential}` }, json: body })).data;
	return { remote_id: data.id, url: data.web_url ?? null, status: data.status };
}
