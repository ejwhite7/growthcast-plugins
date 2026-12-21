// Small Markdown to HTML converter for the subset posts use: headings, paragraphs, lists, quotes, code, rules, links, images, emphasis.
// Everything is escaped first, so post text can never inject markup.
const esc = (s) => s.replace(/&/gu, "&amp;").replace(/</gu, "&lt;").replace(/>/gu, "&gt;").replace(/"/gu, "&quot;");
const safeUrl = (u) => (/^(https?:|mailto:|\/|#)/iu.test(u) ? u : "#");

function inline(text, { rewrite = (u) => u } = {}) {
	const slots = [];
	const keep = (html) => `\u0000${slots.push(html) - 1}\u0000`;
	let t = text.replace(/`([^`]+)`/gu, (_, c) => keep(`<code>${esc(c)}</code>`));
	t = t.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/gu, (_, alt, src, title) => keep(`<img src="${esc(safeUrl(rewrite(src)))}" alt="${esc(alt)}"${title ? ` title="${esc(title)}"` : ""}>`));
	t = t.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/gu, (_, label, href, title) => keep(`<a href="${esc(safeUrl(rewrite(href)))}"${title ? ` title="${esc(title)}"` : ""}>${esc(label)}</a>`));
	t = esc(t).replace(/\*\*([^*]+)\*\*/gu, "<strong>$1</strong>").replace(/(^|[^*\w])\*([^*\n]+)\*(?!\*)/gu, "$1<em>$2</em>");
	return t.replace(/\u0000(\d+)\u0000/gu, (_, i) => slots[Number(i)]);
}

/** options.rewrite(url) maps image and link targets, for example site-relative to absolute. options.dropH1 removes the leading H1. */
export function markdownToHtml(md, options = {}) {
	const lines = md.replace(/\r\n/gu, "\n").split("\n");
	const out = [];
	let i = 0, dropped = !options.dropH1;
	const il = (s) => inline(s, options);
	while (i < lines.length) {
		const line = lines[i];
		if (!line.trim()) { i += 1; continue; }
		const fence = line.match(/^```(\w*)/u);
		if (fence) { const code = []; i += 1; while (i < lines.length && !lines[i].startsWith("```")) code.push(lines[i++]); i += 1; out.push(`<pre><code>${esc(code.join("\n"))}</code></pre>`); continue; }
		const h = line.match(/^(#{1,6})\s+(.*)$/u);
		if (h) { if (!dropped && h[1].length === 1) dropped = true; else out.push(`<h${h[1].length}>${il(h[2].trim())}</h${h[1].length}>`); i += 1; continue; }
		if (/^(-{3,}|\*{3,})\s*$/u.test(line)) { out.push("<hr>"); i += 1; continue; }
		if (/^>\s?/u.test(line)) { const q = []; while (i < lines.length && /^>\s?/u.test(lines[i])) q.push(lines[i++].replace(/^>\s?/u, "")); out.push(`<blockquote><p>${il(q.join(" "))}</p></blockquote>`); continue; }
		const list = line.match(/^(\s*)([-*]|\d+\.)\s+/u);
		if (list) {
			const ordered = /\d/u.test(list[2]), items = [];
			while (i < lines.length && /^(\s*)([-*]|\d+\.)\s+/u.test(lines[i])) items.push(lines[i++].replace(/^\s*([-*]|\d+\.)\s+/u, ""));
			out.push(`<${ordered ? "ol" : "ul"}>${items.map((x) => `<li>${il(x)}</li>`).join("")}</${ordered ? "ol" : "ul"}>`); continue;
		}
		const para = [];
		while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|```|>|(-{3,}|\*{3,})\s*$|\s*([-*]|\d+\.)\s)/u.test(lines[i])) para.push(lines[i++].trim());
		out.push(`<p>${il(para.join(" "))}</p>`);
	}
	return out.join("\n");
}
