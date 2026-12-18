// The map itself: an SVG scatter of every ad (log lifetime spend across, CPA or cost per secondary up) with the account
// and target lines and the two curves that close in on target as spend grows: above the cut line an ad is
// `confidence` sure to miss target, under the scale line as sure to beat it. Drawn the same way in the studio, the HTML
// report and the slides. Pure: a string in, a string out.
import { CONVERSION_LABEL, cutLineAt, esc, fmtInt, fmtMoney, scaleLineAt } from "./model.mjs";

const niceStep = (raw) => {
	const p = 10 ** Math.floor(Math.log10(raw || 1));
	const f = raw / p;
	return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
};
const niceFloor = (v) => 10 ** Math.floor(Math.log10(Math.max(v, 1e-6)));
const shortMoney = (v, cur) => fmtMoney(v, cur, 0).replace(/,000,000$/, "M").replace(/,000$/, "K");

// options: { y: "cpa" | "cps", shown: (ad) => boolean, hideOthers, selected, width, height, compact (fewer labels), lines (override),
//            noun: [one, many] for what the dots are (default ["ad", "ads"]),
//            view: { xmin, xmax, ymin, ymax, ylog } (any part null = the default: spend from min spend, Y from 0 to the cap),
//            title (aria) }. The svg carries data-* with the scales in force so a host can turn pixels back into values.
export function renderChart(result, currency, options = {}) {
	const { y = "cpa", shown = () => true, hideOthers = false, selected = null, width: W = 900, height: H = 520, compact = false } = options;
	const s = result.settings;
	const L = options.lines ?? (y === "cps" ? result.linesSecondary : result.lines);
	const yOf = (a) => (y === "cps" ? a.cps : a.cpa);
	const yName = y === "cps" ? `cost per ${CONVERSION_LABEL[result.secondary]}` : "CPA";
	const m = { t: 44, r: compact ? 150 : 215, b: 44, l: 64 };
	const iw = W - m.l - m.r, ih = H - m.t - m.b;
	const pool = result.ads.filter((a) => !hideOthers || shown(a));
	const spends = pool.map((a) => a.spend);
	const view = options.view ?? {};
	const xmin = Math.max(1, view.xmin || s.minSpend || 100), xmax = Math.max(view.xmax || Math.max(...spends, xmin * 10) * 1.25, xmin * 1.5);
	const lx0 = Math.log10(xmin), lx1 = Math.log10(xmax);
	const X = (v) => m.l + ((Math.log10(Math.max(v, xmin)) - lx0) / (lx1 - lx0)) * iw;
	const ylog = !!view.ylog;
	const ymax = view.ymax || L.cap || Math.max(...pool.map((a) => yOf(a) ?? 0), 1);
	const ymin = ylog ? Math.max(view.ymin || 0, niceFloor(Math.min(...pool.map((a) => yOf(a)).filter((v) => v > 0), ymax / 100))) : Math.max(0, view.ymin || 0);
	const ly0 = Math.log10(Math.max(ymin, 1e-9)), ly1 = Math.log10(ymax);
	const Y = ylog ? (v) => m.t + ih - ((Math.log10(Math.max(v, ymin)) - ly0) / (ly1 - ly0)) * ih : (v) => m.t + ih - ((Math.min(v, ymax) - ymin) / (ymax - ymin)) * ih;
	const ticksX = [];
	for (let p = Math.floor(lx0); p <= Math.ceil(lx1); p++) for (const f of lx1 - lx0 < 1.2 ? [1, 2, 5] : [1]) {
		const v = f * 10 ** p;
		if (v >= xmin && v <= xmax) ticksX.push(v);
	}
	const ticksY = [];
	if (ylog) {
		for (let p = Math.floor(ly0); p <= Math.ceil(ly1); p++) for (const f of [1, 2, 5]) {
			const v = f * 10 ** p;
			if (v >= ymin && v <= ymax) ticksY.push(v);
		}
	} else {
		const stepY = niceStep((ymax - ymin) / 6);
		for (let v = Math.ceil(ymin / stepY) * stepY; v <= ymax + 1e-9; v += stepY) ticksY.push(v);
	}
	// In view: inside the X range and not under the Y floor. Above the Y top goes to the off-chart strip, as always.
	const inX = (a) => a.spend >= xmin && a.spend <= xmax;
	const inY = (v) => v == null || v >= ymin;
	const conf = L.confidence ?? s.confidence ?? 0.9, pct = `${Math.round(conf * 100)}%`;
	const rules = (compact
		? [["account", `account ${fmtMoney(L.account, currency, 0)}`, L.account], ["target", `target ${fmtMoney(L.target, currency, 0)}`, L.target]]
		: [["account", `account ${yName} ${fmtMoney(L.account, currency)}`, L.account], ["target", `target ${fmtMoney(L.target, currency)}${s.targetMode === "cpa" ? "" : ` · ${Math.round(s.targetPct * 100)}% under`}`, L.target]]
	).filter(([, , v]) => v > 0 && v <= ymax && v >= ymin);
	// The two curves, sampled across the visible spend range in log steps.
	const N = 96, xs = Array.from({ length: N + 1 }, (_, i) => 10 ** (lx0 + ((lx1 - lx0) * i) / N));
	const curve = (f) => xs.map((x) => [x, f(x)]);
	const cut = L.target > 0 ? curve((x) => cutLineAt(x, L.target, conf)) : [], scale = L.target > 0 ? curve((x) => scaleLineAt(x, L.target, conf)) : [];
	const clampY = (v) => Math.min(Math.max(v, ymin), ymax);
	const path = (pts) => {
		// Keep the visible run; enter from the top (cut) or bottom (scale) edge where the curve comes into view.
		const out = [];
		pts.forEach(([x, v], i) => {
			const inside = Number.isFinite(v) && v <= ymax && v >= ymin;
			const prev = pts[i - 1];
			if (inside && !out.length && prev) out.push([x, clampY(Number.isFinite(prev[1]) ? prev[1] : ymax)]);
			if (inside) out.push([x, v]);
		});
		return out.map(([x, v], i) => `${i ? "L" : "M"}${X(x).toFixed(1)} ${Y(v).toFixed(1)}`).join("");
	};
	const cutPath = path(cut), scalePath = path(scale);
	const zone = (pts, edge) => {
		const vis = pts.filter(([, v]) => Number.isFinite(v));
		if (!vis.length) return "";
		const d = vis.map(([x, v], i) => `${i ? "L" : "M"}${X(x).toFixed(1)} ${Y(clampY(v)).toFixed(1)}`).join("");
		return `${d}L${X(vis[vis.length - 1][0]).toFixed(1)} ${edge.toFixed(1)}L${X(vis[0][0]).toFixed(1)} ${edge.toFixed(1)}Z`;
	};
	const cutZone = zone(cut, m.t), scaleZone = zone(scale, m.t + ih);
	const endOf = (pts) => [...pts].reverse().find(([, v]) => Number.isFinite(v) && v <= ymax && v >= ymin);
	const curveLabels = [
		cutPath && endOf(cut) ? ["kill", compact ? `cut · ${pct}` : `cut · ${pct} sure to miss`, endOf(cut)[1]] : null,
		scalePath && endOf(scale) ? ["scale", compact ? `scale · ${pct}` : `scale · ${pct} sure to beat`, endOf(scale)[1]] : null,
	].filter(Boolean);
	// Right-hand labels, nudged apart so lines that have closed in on target stay readable.
	const labels = [...rules, ...curveLabels].map(([k, label, v]) => ({ k, label, y: Y(v) + 4 })).sort((a, b) => a.y - b.y);
	for (let i = 1; i < labels.length; i++) labels[i].y = Math.max(labels[i].y, labels[i - 1].y + 14);
	for (let i = labels.length - 2; i >= 0; i--) if (labels[i + 1].y > m.t + ih + 4) labels[i].y = Math.min(labels[i].y, labels[i + 1].y - 14);
	const color = (a) => (a.action === "kill" ? "var(--error)" : a.action === "scale" || a.action === "revive" ? "var(--good)" : a.action === "test" ? "var(--muted)" : "var(--line-2)");
	const order = (a) => (shown(a) ? 1 : 0) + (a.id === selected ? 2 : 0);
	const dots = [...pool].filter((a) => inX(a) && inY(yOf(a))).sort((a, b) => order(a) - order(b)).map((a) => {
		const v = yOf(a), dim = !shown(a), off = v == null || v > ymax;
		const cx = X(a.spend).toFixed(1), cy = (off ? m.t - 16 : Y(v)).toFixed(1);
		const c = color(a), sel = a.id === selected;
		const mark = off
			? `<path class="mark" d="M${cx - 4.5} ${cy - 4.5}L${+cx + 4.5} ${+cy + 4.5}M${+cx + 4.5} ${cy - 4.5}L${cx - 4.5} ${+cy + 4.5}" stroke="${c}" stroke-width="${a.live ? 2.4 : 1.4}" fill="none"/>`
			: `<circle class="mark" cx="${cx}" cy="${cy}" r="5.5" fill="${a.live ? c : "var(--card)"}" stroke="${a.live ? "var(--card)" : c}" stroke-width="${a.live ? 1.5 : 1.8}"/>`;
		return `<g class="dot${dim ? " dim" : ""}${sel ? " sel" : ""}" data-id="${esc(a.id)}">${sel ? `<circle cx="${cx}" cy="${cy}" r="11" fill="none" stroke="${c}" stroke-width="2"/>` : ""}${mark}<circle class="hit" cx="${cx}" cy="${cy}" r="10" fill="transparent"/></g>`;
	}).join("");
	// Spend after the data said cut: from where a live cut ad crossed the cut line (at today's CPA) to where it is now.
	const late = pool.filter((a) => a.live && a.zone === "cut" && a.overspend > 0 && a.crossedAt && shown(a) && inX(a) && yOf(a) != null && yOf(a) <= ymax && yOf(a) >= ymin && (y === "cps") === !!a.gradeBySecondary).map((a) => {
		const x0 = X(Math.max(a.crossedAt, xmin)), x1 = X(a.spend), cy = Y(yOf(a));
		return x1 - x0 > 8 ? `<g class="late"><line x1="${x0.toFixed(1)}" x2="${(x1 - 7).toFixed(1)}" y1="${cy.toFixed(1)}" y2="${cy.toFixed(1)}"/><line x1="${x0.toFixed(1)}" x2="${x0.toFixed(1)}" y1="${(cy - 4).toFixed(1)}" y2="${(cy + 4).toFixed(1)}"/></g>` : "";
	}).join("");
	const outside = pool.filter((a) => shown(a) && !(inX(a) && inY(yOf(a)))).length;
	// The strip says what its marks are: no conversions yet (no CPA, so placed by spend alone) or a CPA above the view.
	const inStrip = pool.filter((a) => shown(a) && inX(a) && inY(yOf(a)));
	const none = inStrip.filter((a) => yOf(a) == null).length, high = inStrip.filter((a) => yOf(a) != null && yOf(a) > ymax).length;
	const [one, many] = options.noun ?? ["ad", "ads"], count = (n) => `${fmtInt(n)} ${n === 1 ? one : many}`;
	const convWord = CONVERSION_LABEL[y === "cps" ? result.secondary : result.primary];
	const stripText = [none ? `no ${convWord}s yet: ${count(none)}, placed by spend` : "", high ? `${yName} above ${fmtMoney(ymax, currency, 0)}: ${count(high)}` : ""].filter(Boolean);
	const stripLabel = `${stripText.length ? `↑ ${stripText.join(" · ")}` : "↑ off the chart: none"}${outside ? ` · ${outside} outside this view` : ""}`;
	return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(options.title ?? `Every ad: lifetime spend against ${yName}`)}" data-xmin="${xmin}" data-xmax="${xmax}" data-ymin="${ymin}" data-ymax="${ymax}" data-ylog="${ylog ? 1 : 0}" data-plot="${m.l},${m.t},${iw},${ih}" data-outside="${outside}">
<g class="grid">${ticksY.map((v) => `<line x1="${m.l}" x2="${m.l + iw}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/>`).join("")}${ticksX.map((v) => `<line y1="${m.t}" y2="${m.t + ih}" x1="${X(v).toFixed(1)}" x2="${X(v).toFixed(1)}"/>`).join("")}</g>
<line x1="${m.l}" x2="${m.l + iw}" y1="${m.t - 4}" y2="${m.t - 4}" class="strip"/>
<text class="strip-label" x="${m.l}" y="${m.t - 24}">${esc(stripLabel)}</text>
<g class="axis">${ticksX.map((v) => `<text x="${X(v).toFixed(1)}" y="${H - 14}" text-anchor="middle">${esc(shortMoney(v, currency))}</text>`).join("")}${ticksY.map((v) => `<text x="${m.l - 8}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end">${esc(fmtMoney(v, currency, ymax - ymin < 20 ? 2 : 0))}</text>`).join("")}</g>
<text class="axis-name" x="${m.l + iw / 2}" y="${H - 1}" text-anchor="middle">lifetime spend (log)${ylog ? ` · ${esc(yName)} (log)` : ""}</text>
<path class="zone kill" d="${cutZone}"/><path class="zone scale" d="${scaleZone}"/>
${rules.map(([k, , v]) => `<line class="rule ${k}" x1="${m.l}" x2="${m.l + iw}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/>`).join("")}
${cutPath ? `<path class="curve kill" d="${cutPath}"/>` : ""}${scalePath ? `<path class="curve scale" d="${scalePath}"/>` : ""}
${labels.map((l) => `<text class="rule-label ${l.k}" x="${m.l + iw + 8}" y="${l.y.toFixed(1)}">${esc(l.label)}</text>`).join("")}
${late}
${dots}
</svg>`;
}

// The chart's own styles, for pages that don't load studio.css (report, slides). Colours come from tokens.css.
export const CHART_CSS = `
svg.chart { display: block; width: 100%; height: auto; font-family: var(--sans); }
svg.chart text { fill: var(--muted); font-size: 12px; }
svg.chart .grid line { stroke: var(--line); }
svg.chart .strip { stroke: var(--line-2); stroke-dasharray: 2 3; }
svg.chart .strip-label, svg.chart .axis-name { font-size: 11px; fill: var(--muted); font-family: var(--mono); }
svg.chart .rule { stroke-dasharray: 6 5; stroke-width: 1.5; }
svg.chart .rule.account { stroke: var(--muted); stroke-dasharray: 2 4; }
svg.chart .rule.target { stroke: var(--fg); }
svg.chart .curve { fill: none; stroke-width: 2.2; }
svg.chart .curve.kill { stroke: var(--error); }
svg.chart .curve.scale { stroke: var(--good); }
svg.chart .zone { stroke: none; pointer-events: none; }
svg.chart .zone.kill { fill: var(--error); opacity: .07; }
svg.chart .zone.scale { fill: var(--good); opacity: .07; }
svg.chart .late line { stroke: var(--error); stroke-width: 1.5; opacity: .75; }
svg.chart .rule-label { font-size: 12px; font-weight: 600; font-family: var(--mono); }
svg.chart .rule-label.kill { fill: var(--error); }
svg.chart .rule-label.scale { fill: var(--good); }
svg.chart .rule-label.target { fill: var(--fg); }
svg.chart .rule-label.account { fill: var(--muted); font-weight: 400; }
svg.chart .dot { cursor: pointer; }
svg.chart .dot.dim { opacity: .14; pointer-events: none; }
.legend { display: flex; gap: 16px; flex-wrap: wrap; padding: 6px 2px; color: var(--muted); font-size: 12px; font-family: var(--mono); }
.legend span { display: inline-flex; align-items: center; gap: 6px; }
.legend i { width: 11px; height: 11px; border-radius: 50%; display: inline-block; border: 2px solid var(--line-2); background: var(--line-2); }
.legend i.kill { border-color: var(--error); background: var(--error); }
.legend i.scale { border-color: var(--good); background: var(--good); }
.legend i.hollow { background: var(--card); }
.legend i.hollow.scale { border-color: var(--good); }
.legend i.late { border: 0; background: none; border-radius: 0; width: auto; height: auto; color: var(--error); font-style: normal; }
.legend i.x { border: 0; background: none; border-radius: 0; width: auto; height: auto; color: var(--error); font-style: normal; font-weight: 700; }
`;
export const LEGEND_HTML = `<div class="legend"><span><i class="kill"></i>Cut</span><span><i class="scale"></i>Scale</span><span><i class="hollow scale"></i>Revive (turn back on)</span><span><i></i>Watch / testing, live</span><span><i class="late">⊢</i>Spend after it crossed the cut line</span><span><i class="hollow"></i>Not live</span><span><i class="x">×</i>Off the chart</span></div>`;
