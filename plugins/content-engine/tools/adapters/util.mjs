import { Buffer } from "node:buffer";
/** Credentials only ever go to the origin the project configured, and only over https (or loopback, for tests). */
export function origin(url, what) {
	let u;
	try { u = new URL(url); } catch { throw new Error(`${what} is not a valid URL: ${url}`); }
	const local = ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
	if (u.protocol !== "https:" && !(local && u.protocol === "http:")) throw new Error(`${what} must use https: ${url}`);
	return u.origin;
}
export async function call(ctx, method, url, { headers = {}, json, body } = {}) {
	const res = await ctx.fetch(url, { method, headers: { ...(json ? { "content-type": "application/json" } : {}), ...headers }, body: json ? JSON.stringify(json) : body });
	const text = await res.text();
	let data; try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text.slice(0, 300) }; }
	if (res.status === 401 || res.status === 403) throw new Error(`${ctx.adapter} rejected the credential (HTTP ${res.status}). Check its permissions; the credential was not changed.`);
	if (!res.ok) throw new Error(`${ctx.adapter} ${method} ${new URL(url).pathname} failed: HTTP ${res.status} ${(data.message ?? data.errors?.[0]?.message ?? data.raw ?? "").toString().slice(0, 200)}`);
	return data;
}
export const mimeOf = (name) => ({ png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml" })[name.split(".").pop().toLowerCase()] ?? "application/octet-stream";
export const b64 = (s) => Buffer.from(s).toString("base64");
