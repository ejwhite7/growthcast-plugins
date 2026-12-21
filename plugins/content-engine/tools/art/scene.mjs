import { createHash } from "node:crypto";

/**
 * Blog artwork in the language of the event session cards: an ink ground, cream line work,
 * one coral accent and one violet marker. Each motif is a plain diagram of the post's subject.
 * Pure and deterministic: the same slug and title always give the same SVG. No text, no fonts.
 */
export const SCENE_VERSION = "content-engine-scene-v1";
export const SCENE_WIDTH = 960;
export const SCENE_HEIGHT = 540;
const SCENE_SCALE = 1.15;

// Line work is the kit's paper colour at 50%, 32% and 22% over its ink; the accents at 45%, flattened to solid
// colours so every rasteriser gives the same result.
import { mix } from "../brandkit.mjs";
export function paletteFromKit(colors) {
	return Object.freeze({
		ink: colors.ink, cream: colors.paper,
		mid: mix(colors.ink, colors.paper, 0.5), soft: mix(colors.ink, colors.paper, 0.32), dim: mix(colors.ink, colors.paper, 0.22),
		coral: colors.accent, coralSoft: mix(colors.ink, colors.accent, 0.45),
		violet: colors.accent2, violetSoft: mix(colors.ink, colors.accent2, 0.45),
	});
}
// Set per call by renderBlogSceneSvg; rendering is synchronous, so there is no interleaving.
let C = paletteFromKit({ ink: "#242426", paper: "#f4f1e9", accent: "#ff6b4a", accent2: "#7c5cf6" });

function seededRandom(seedText) {
  let a = createHash("sha256").update(seedText).digest().readInt32BE(0);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function builder() {
  const parts = [];
  const n = (value) => Number(Number(value).toFixed(1));
  const dashed = (dash) => (dash ? ` stroke-dasharray="${dash}"` : "");
  return {
    parts,
    line: (x1, y1, x2, y2, colour = C.mid, width = 3, dash) =>
      parts.push(`<line x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}" stroke="${colour}" stroke-width="${width}" stroke-linecap="round"${dashed(dash)}/>`),
    path: (d, colour = C.mid, width = 3, dash) =>
      parts.push(`<path d="${d}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"${dashed(dash)}/>`),
    // Square corners throughout, to sit with the site's square cards.
    rect: (x, y, w, h, fill = "none", stroke = "none", strokeWidth = 0) =>
      parts.push(`<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}"/>`),
    circ: (x, y, r, fill = "none", stroke = "none", strokeWidth = 0) =>
      parts.push(`<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}"/>`),
  };
}

/** Every motif keeps its drawing inside x 180-790, y 80-480, so a 4:3 centre crop loses nothing. */
const MOTIFS = {
  // The quote is the small part above the line; the rest of the cost sits below it.
  cost(b, r) {
    b.line(190, 206, 770, 206, C.dim, 2, "6 10");
    b.rect(410, 122, 140, 64, C.coral);
    b.rect(432, 144, 64, 8, C.ink);
    b.rect(432, 160, 40, 8, C.ink);
    const flagged = 1 + Math.floor(r() * 3);
    [260, 340, 420, 500].forEach((w, k) => {
      const y = 226 + k * 66;
      const x = 480 - w / 2;
      const on = k === flagged;
      b.rect(x, y, w, 54, "none", on ? C.violet : C.mid, 2);
      b.rect(x + 18, y + 23, w * (0.3 + r() * 0.25), 8, on ? C.violet : C.dim);
    });
  },
  // Work converges on one review point; what passes moves on, what fails drops out.
  automation(b, r) {
    b.path("M190 100 C 400 100, 520 120, 770 120", C.dim, 2, "6 10");
    b.path("M190 440 C 400 440, 520 420, 770 420", C.dim, 2, "6 10");
    const lead = Math.floor(r() * 5);
    const second = (lead + 1 + Math.floor(r() * 4)) % 5;
    const lift = Math.floor(r() * 3) * 20;
    [150, 210, 270, 330, 390].forEach((y, k) => {
      const on = k === lead;
      b.rect(196, y - 15, 30, 30, on ? C.violet : "none", on || k === second ? C.violet : C.mid, 2);
      b.path(`M226 ${y} C 360 ${y}, 380 270, 474 270`, on ? C.violet : C.mid, on ? 4 : 2.5);
    });
    b.path(`M526 270 C 610 270, 640 ${220 - lift}, 740 ${180 - lift}`, C.coral, 6);
    b.circ(740, 180 - lift, 10, C.coral);
    b.path("M526 270 C 600 270, 640 330, 714 368", C.dim, 2, "4 8");
    b.circ(720, 372, 7, "none", C.mid, 2);
    b.circ(500, 270, 26, C.ink, C.cream, 3);
    b.path("M488 270 L497 280 L514 260", C.cream, 3.5);
  },
  // An answer with citations; one of them points at your source.
  citations(b, r) {
    b.rect(180, 84, 400, 300, "none", C.dim, 2);
    b.circ(214, 118, 10, C.violet);
    b.rect(236, 112, 104, 12, C.mid);
    const widths = [300, 250, 330, 200, 290, 170, 240];
    const cited = 1 + Math.floor(r() * 2);
    const other = 3 + Math.floor(r() * 3);
    const chosen = Math.floor(r() * 3);
    const passed = (chosen + 1 + Math.floor(r() * 2)) % 3;
    widths.forEach((w, k) => {
      const y = 158 + k * 30;
      b.rect(206, y, w, 10, C.dim);
      if (k === cited || k === other) b.rect(206 + w + 12, y - 6, 30, 22, k === cited ? C.coral : "none", k === cited ? C.coral : C.mid, 2);
    });
    const tiles = [112, 232, 352];
    tiles.forEach((y, k) => {
      const on = k === chosen;
      b.rect(660, y, 120, 84, on ? C.coral : "none", on ? C.coral : C.mid, 2);
      [64, 84, 46].forEach((w, i) => b.rect(678, y + 20 + i * 18, w, 8, on ? C.ink : C.dim));
    });
    const chip = (k) => [206 + widths[k] + 42, 163 + k * 30];
    const [ox, oy] = chip(other);
    const [cx, cy] = chip(cited);
    b.path(`M${ox} ${oy} C ${ox + 100} ${oy}, 590 ${tiles[passed] + 42}, 660 ${tiles[passed] + 42}`, C.dim, 2, "4 8");
    b.path(`M${cx} ${cy} C ${cx + 90} ${cy}, 580 ${tiles[chosen] + 42}, 660 ${tiles[chosen] + 42}`, C.coral, 4);
    b.circ(660, tiles[chosen] + 42, 6, C.coral);
  },
  // Noisy points, one trend, and the few readings worth explaining.
  analytics(b, r) {
    b.line(210, 440, 770, 440, C.dim, 2);
    b.line(210, 100, 210, 440, C.dim, 2);
    const trend = (x) => 410 - ((x - 210) / 560) ** 1.35 * 290;
    for (let k = 0; k < 64; k += 1) {
      const x = 236 + r() * 510;
      const y = trend(x) + (r() - 0.5) * 150;
      if (y > 110 && y < 428) b.circ(x, y, 3.5, C.dim);
    }
    [0.28, 0.52, 0.74].forEach((t) => {
      const x = 230 + t * 520 + (r() - 0.5) * 30;
      const y = trend(x) + (r() < 0.5 ? -1 : 1) * (36 + r() * 30);
      b.line(x, y, x, trend(x), C.violet, 2, "3 6");
      b.circ(x, y, 7, C.violet);
    });
    let d = "";
    for (let x = 230; x <= 750; x += 20) d += `${d ? "L" : "M"}${x} ${trend(x).toFixed(1)}`;
    b.path(d, C.coral, 5);
    b.circ(750, trend(750), 10, C.coral);
  },
  // A chosen route through the options, and the one not taken.
  route(b, r) {
    for (let i = 0; i < 9; i += 1) for (let j = 0; j < 5; j += 1) b.circ(200 + i * 70, 130 + j * 70, 3, C.dim);
    if (r() < 0.5) {
      b.path("M200 410 V340 H410 V410 H620", C.dim, 2, "4 8");
      b.circ(620, 410, 7, "none", C.mid, 2);
    } else {
      b.path("M340 270 H270 V130 H480", C.dim, 2, "4 8");
      b.circ(480, 130, 7, "none", C.mid, 2);
    }
    b.path("M200 410 H340 V270 H550 V200 H690", C.mid, 3);
    b.path("M690 200 V130 H760", C.coral, 5);
    b.circ(340, 270, 8, C.violet);
    b.circ(550, 200, 8, C.violet);
    b.circ(200, 410, 10, C.ink, C.cream, 3);
    b.circ(760, 130, 10, C.coral);
    b.circ(760, 130, 22, "none", C.coral, 2);
  },
  // A loop that grows with each turn.
  loop(b, r) {
    const cx = 480;
    const cy = 270;
    const end = 6.2 * Math.PI;
    const point = (t) => [cx + Math.cos(t) * (20 + t * 8.2), cy + Math.sin(t) * (20 + t * 8.2)];
    const segment = (from, to) => {
      let d = "";
      for (let t = from; t <= to; t += 0.05) {
        const [x, y] = point(t);
        d += `${d ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
      }
      return d;
    };
    b.path(segment(0, end), C.mid, 3);
    b.path(segment(4.2 * Math.PI, end), C.coral, 6);
    const [ex, ey] = point(end);
    b.circ(ex, ey, 10, C.coral);
    [1.2, 2.6, 3.9].forEach((t) => {
      const [x, y] = point((t + (r() - 0.5) * 0.5) * Math.PI);
      b.circ(x, y, 7, C.violet);
    });
    b.circ(cx, cy, 8, C.cream);
  },
  // Each stage is narrower than the last; the people lost at a stage sit beside it.
  funnel(b, r) {
    const widths = [540, 420, 310, 210, 130];
    widths.forEach((w, k) => {
      const y = 96 + k * 74;
      const x = 480 - w / 2;
      const last = k === widths.length - 1;
      b.rect(x, y, w, 44, last ? C.coral : "none", last ? C.coral : k === 3 ? C.violet : C.mid, 2);
      if (k === 0 || last) return;
      const lost = Math.round((widths[k - 1] - w) / 2 / 20) - (r() < 0.5 ? 1 : 0);
      for (let i = 0; i < lost; i += 1) b.circ(x + w + 20 + i * 20, y + 22, 4, C.dim);
    });
    b.circ(480 - 105 + 24, 96 + 3 * 74 + 22, 7, C.violet);
    b.rect(480 - 65 + 18, 96 + 4 * 74 + 18, 60, 8, C.ink);
  },
  // Three teams, one flow, with the handoffs drawn in.
  lanes(b, r) {
    [160, 270, 380].forEach((y) => b.line(190, y, 770, y, C.dim, 2));
    [[640, 380], [720, 380], [250, 160], [350, 160], [240, 270], [700, 270]].forEach(([x, y]) => {
      if (r() < 0.75) b.rect(x - 9, y - 9, 18, 18, C.ink, C.dim, 2);
    });
    const shift = [-40, 0, 40][Math.floor(r() * 3)];
    const marked = 1 + Math.floor(r() * 3);
    const steps = [[230, 380], [330, 380], [430 + shift, 270], [530 + shift, 270], [630, 160]];
    b.path(`M230 380 H330 C 390 380, ${370 + shift} 270, ${430 + shift} 270 H${530 + shift} C ${590 + shift} 270, 570 160, 630 160`, C.mid, 3);
    b.path("M630 160 H740", C.coral, 5);
    b.circ(740, 160, 10, C.coral);
    steps.forEach(([x, y], k) => b.rect(x - 14, y - 14, 28, 28, k === marked ? C.violet : C.ink, k === marked ? C.violet : C.mid, 2));
    for (let x = 230; x <= 730; x += 100) b.line(x, 452, x, 462, C.dim, 2);
  },
  // Rings out from one point; a few accounts light up.
  signals(b, r) {
    [140, 220, 300, 380, 460, 540].forEach((radius, k) => b.circ(200, 500, radius, "none", k % 2 ? C.dim : C.soft, 2));
    for (let k = 0; k < 34; k += 1) {
      const a = -r() * 0.48 * Math.PI;
      const d = 110 + r() * 470;
      const x = 200 + Math.cos(a) * d;
      const y = 500 + Math.sin(a) * d;
      if (x < 790 && y > 80 && y < 470) b.circ(x, y, 4, C.mid);
    }
    [[470, 300, C.coral, C.coralSoft], [600, 170, C.violet, C.violetSoft], [370, 170, C.violet, C.violetSoft]].forEach(([x, y, colour, soft]) => {
      b.circ(x, y, 30, "none", soft, 2);
      b.circ(x, y, 18, "none", colour, 2);
      b.circ(x, y, 8, colour);
    });
    b.path("M470 300 C 540 330, 580 345, 640 372", C.coral, 3);
    b.rect(640, 356, 130, 76, C.ink, C.coral, 2);
    b.rect(658, 378, 70, 8, C.mid);
    b.rect(658, 398, 46, 8, C.dim);
  },
  // Each step up carries more users than the one before.
  steps(b, r) {
    b.line(200, 470, 780, 470, C.dim, 2);
    b.path("M200 440 H330 V360 H460 V280 H590 V200 H720", C.mid, 3);
    b.path("M720 200 V120 H780", C.coral, 5);
    b.circ(780, 120, 10, C.coral);
    [[1, 200, 440], [2, 330, 360], [3, 460, 280], [5, 590, 200]].forEach(([count, x, y], k) => {
      for (let i = 0; i < count; i += 1) {
        const hot = k === 2 && i === 0;
        b.circ(x + 26 + (i % 3) * 30 + (r() - 0.5) * 6, y - 22 - Math.floor(i / 3) * 26, hot ? 7 : 5.5, hot ? C.violet : C.mid);
      }
    });
  },
  // A register of assumptions; the flagged one is where the forecast forks.
  audit(b, r) {
    const flagged = 1 + Math.floor(r() * 3);
    const widths = [170, 130, 190, 150, 110];
    widths.forEach((w, k) => {
      const y = 120 + k * 64;
      const on = k === flagged;
      b.rect(190, y, 24, 24, on ? C.coral : "none", on ? C.coral : C.mid, 2);
      if (on) b.rect(232, y + 7, w, 10, "none", C.coral, 2);
      else {
        b.path(`M196 ${y + 12} L201 ${y + 18} L209 ${y + 6}`, C.cream, 2.5);
        b.rect(232, y + 7, w, 10, C.dim);
      }
    });
    const fy = 132 + flagged * 64;
    b.path(`M${246 + widths[flagged]} ${fy} C 480 ${fy}, 520 300, 590 300`, C.dim, 2, "4 8");
    b.line(470, 440, 790, 440, C.dim, 2);
    b.path("M470 400 C 520 390, 550 330, 590 300", C.cream, 4);
    b.path("M590 300 C 650 255, 700 170, 780 120", C.dim, 2.5, "6 9");
    b.path("M590 300 C 660 300, 720 320, 780 330", C.dim, 2.5, "6 9");
    b.path("M590 300 C 660 270, 710 240, 780 215", C.coral, 5);
    b.circ(780, 215, 10, C.coral);
    b.circ(590, 300, 7, C.violet);
  },
  // Months already closed, then the months ahead with a range around the expected line.
  forecast(b, r) {
    b.line(190, 440, 780, 440, C.dim, 2);
    const actual = 4 + Math.floor(r() * 4);
    const slope = 14 + r() * 14;
    const tops = [];
    let height = 60 + r() * 30;
    for (let k = 0; k < 12; k += 1) {
      const projected = k >= actual;
      const x = 200 + k * 48 + (projected ? 12 : 0);
      height = Math.min(330, height + (projected ? slope : 13) + r() * 8);
      tops.push([x + 15, 440 - height]);
      b.rect(x, 440 - height, 30, height, "none", projected ? C.dim : C.mid, 2);
    }
    const divider = 197 + actual * 48;
    b.line(divider, 96, divider, 440, C.dim, 2, "4 8");
    b.circ(divider, 96, 7, C.violet);
    const [sx, sy] = tops[actual - 1];
    const [ex, ey] = tops[11];
    b.path(`M${sx} ${sy.toFixed(1)} Q ${(sx + ex) / 2} ${((sy + ey) / 2 - 44).toFixed(1)}, ${ex + 24} ${(ey - 36).toFixed(1)}`, C.soft, 2, "6 9");
    b.path(`M${sx} ${sy.toFixed(1)} Q ${(sx + ex) / 2} ${((sy + ey) / 2 + 44).toFixed(1)}, ${ex + 24} ${(ey + 64).toFixed(1)}`, C.soft, 2, "6 9");
    b.path(`M${sx} ${sy.toFixed(1)} ${tops.slice(actual).map(([x, y]) => `L${x} ${y.toFixed(1)}`).join(" ")}`, C.coral, 5);
    b.circ(ex, ey, 10, C.coral);
  },
  // Opening revenue, steps up for what was added, steps down for what was lost, and the close.
  waterfall(b, r) {
    b.line(190, 440, 780, 440, C.dim, 2);
    const open = 150 + r() * 40;
    const moves = [70 + r() * 40, 30 + r() * 25, -(18 + r() * 16), -(34 + r() * 26)];
    let level = open;
    b.rect(214, 440 - open, 62, open, "none", C.mid, 2);
    moves.forEach((move, k) => {
      const x = 314 + k * 92;
      const next = level + move;
      const top = 440 - Math.max(level, next);
      b.line(x - 38, 440 - level, x, 440 - level, C.dim, 2, "4 6");
      b.rect(x, top, 62, Math.abs(move), move > 0 ? C.mid : "none", move > 0 ? C.mid : C.violet, 2);
      level = next;
    });
    b.line(644, 440 - level, 682, 440 - level, C.dim, 2, "4 6");
    b.rect(682, 440 - level, 62, level, C.coral);
    b.rect(696, 440 - level + 18, 34, 8, C.ink);
  },
  // Records move through a few stages; fewer reach each one.
  kanban(b, r) {
    const moving = Math.floor(r() * 3);
    [4, 3, 2, 1].forEach((count, column) => {
      const x = 186 + column * 152;
      b.rect(x, 106, [70, 56, 84, 62][column], 10, C.mid);
      b.line(x, 130, x + 132, 130, C.dim, 2);
      for (let i = 0; i < count; i += 1) {
        const y = 146 + i * 74;
        const won = column === 3;
        const active = column === 1 && i === moving;
        b.rect(x, y, 132, 58, won ? C.coral : "none", won ? C.coral : active ? C.violet : C.mid, 2);
        b.rect(x + 14, y + 16, [70, 56, 84][i % 3], 8, won ? C.ink : C.dim);
        b.rect(x + 14, y + 34, [44, 64, 36][(i + column) % 3], 8, won ? C.ink : C.dim);
      }
    });
  },
  // Two ways of doing the same job, side by side.
  compare(b, r) {
    b.rect(190, 110, 260, 320, "none", C.mid, 2);
    b.rect(510, 110, 260, 320, "none", C.coral, 2);
    if (r() < 0.5) [0, 1, 2, 3, 4].forEach((k) => b.rect(214, 146 + k * 54, 110 + r() * 100, 12, C.dim));
    else [0, 1, 2].forEach((k) => {
      b.rect(214, 140 + k * 92, 212, 68, "none", C.dim, 2);
      b.rect(232, 168 + k * 92, 80 + r() * 90, 10, C.dim);
    });
    const star = r() < 0.5;
    const nodes = star ? [[570, 180], [700, 180], [635, 270], [570, 360], [700, 360]] : [[635, 160], [570, 270], [700, 270], [570, 380], [700, 380]];
    const links = star ? [[0, 2], [1, 2], [2, 3], [2, 4]] : [[0, 1], [0, 2], [1, 3], [2, 4]];
    const hot = star ? 2 : 0;
    links.forEach(([from, to]) => b.line(nodes[from][0], nodes[from][1], nodes[to][0], nodes[to][1], C.mid, 2.5));
    nodes.forEach(([x, y], k) => b.rect(x - 16, y - 16, 32, 32, k === hot ? C.coral : C.ink, k === hot ? C.coral : C.mid, 2));
    b.line(450, 270, 510, 270, C.dim, 2, "4 8");
    b.circ(480, 270, 8, C.violet);
  },
  // Layers of tools, with one path running down through them.
  stack(b, r) {
    const picks = [Math.floor(r() * 4), Math.floor(r() * 4), Math.floor(r() * 4)];
    [110, 230, 350].forEach((y, layer) => {
      b.rect(220, y, 520, 80, "none", C.dim, 2);
      for (let i = 0; i < 4; i += 1) {
        const on = i === picks[layer];
        const colour = on ? (layer === 1 ? C.violet : C.coral) : C.mid;
        b.rect(244 + i * 122, y + 18, 90, 44, on && layer !== 1 ? C.coral : "none", colour, 2);
        b.rect(258 + i * 122, y + 36, 40 + ((i + layer) % 3) * 10, 8, on && layer !== 1 ? C.ink : C.dim);
      }
    });
    const centre = (layer) => 289 + picks[layer] * 122;
    b.path(`M${centre(0)} 172 C ${centre(0)} 210, ${centre(1)} 210, ${centre(1)} 248`, C.coral, 3);
    b.path(`M${centre(1)} 292 C ${centre(1)} 330, ${centre(2)} 330, ${centre(2)} 368`, C.coral, 3);
  },
  // A share of someone's time: part of the ring, some of the days.
  share(b, r) {
    b.circ(350, 270, 130, "none", C.mid, 3);
    const end = -Math.PI / 2 + (0.28 + r() * 0.1) * 2 * Math.PI;
    b.path(`M350 140 A130 130 0 0 1 ${(350 + Math.cos(end) * 130).toFixed(1)} ${(270 + Math.sin(end) * 130).toFixed(1)}`, C.coral, 9);
    b.circ(350, 270, 8, C.cream);
    b.line(350, 270, 350, 170, C.cream, 3);
    for (let row = 0; row < 4; row += 1) {
      for (let column = 0; column < 5; column += 1) {
        const on = column === 1 || column === 3;
        const marked = on && row === 2 && column === 3;
        b.rect(560 + column * 44, 166 + row * 52, 30, 30, on ? (marked ? C.violet : C.coral) : "none", on ? (marked ? C.violet : C.coral) : C.mid, 2);
      }
    }
  },
  // Many inputs, a few that matter, one line that counts.
  convergence(b, r) {
    for (let k = 0; k < 70; k += 1) b.circ(190 + r() * 180, 90 + r() * 360, 3.5, C.dim);
    [[290, 150], [250, 260], [330, 330], [230, 400]].forEach(([x, y]) => {
      b.path(`M${x} ${y} C 440 ${y}, 430 300, 520 300`, C.mid, 2.5);
      b.circ(x, y, 6, C.violet);
    });
    [[540, 380], [590, 340], [640, 280]].forEach(([x, y], k) => b.rect(x, y, 30, 450 - y, k === 2 ? C.coral : "none", k === 2 ? C.coral : C.mid, 2));
    b.line(520, 450, 700, 450, C.mid, 2);
    b.path("M520 300 C 580 300, 640 200, 730 110", C.coral, 5);
    b.circ(730, 110, 10, C.coral);
  },
};

export const MOTIF_NAMES = Object.freeze(Object.keys(MOTIFS));

// First match wins, so the specific subjects sit above the broad ones.
const RULES = [
  ["compare", /\b(vs|versus|compared|comparison)\b/u],
  ["share", /\b(fractional|part time|interim)\b/u],
  ["stack", /\b(tools|tool|software|stack|platform|platforms)\b/u],
  ["cost", /\b(cost|costs|pricing|price|budget|spend|roi)\b/u],
  ["citations", /\b(answer engine|aeo|geo|ai search|seo|citation|citations|cited|llm)\b/u],
  ["audit", /\b(assumption|assumptions|audit|audits)\b/u],
  ["waterfall", /\b(waterfall|bridge)\b/u],
  ["forecast", /\b(forecast|forecasts|forecasting|scenario|scenarios|projection)\b/u],
  ["kanban", /\b(crm|hubspot|salesforce|pipeline stages|deal stages)\b/u],
  ["funnel", /\b(trial|conversion|funnel|activation|onboarding|cro)\b/u],
  ["loop", /\b(lifecycle|retention|churn|renewal|renewals|nurture|email)\b/u],
  ["steps", /\b(product led|plg|self serve|freemium|expansion|upsell)\b/u],
  ["analytics", /\b(analytics|attribution|measurement|metrics|reporting|dashboard|tracking)\b/u],
  ["lanes", /\b(operating model|gtm|revops|go to market|process|cadence|alignment|handoff)\b/u],
  ["route", /\b(consultant|consultants|agency|fractional|hire|hiring|choose|vendor|partner)\b/u],
  ["signals", /\b(linkedin|ads|paid|targeting|abm|account based|demand gen|campaign|campaigns)\b/u],
  ["automation", /\b(ai|automation|agent|agents|workflow|workflows)\b/u],
];
const FALLBACK = ["convergence", "loop", "signals", "route", "analytics", "lanes"];

/** Chooses the motif for a post from its slug and title; unknown subjects get a stable pick. */
export function pickMotif({ slug, title = "" }) {
  const subject = `${slug} ${title}`.toLowerCase().replace(/[^a-z0-9]+/gu, " ");
  for (const [motif, pattern] of RULES) if (pattern.test(subject)) return motif;
  return FALLBACK[createHash("sha256").update(slug).digest()[0] % FALLBACK.length];
}

/**
 * Returns the scene as an SVG document at the requested pixel size. Any aspect from 4:3 to 16:9
 * is safe: the scene is cropped around its centre.
 */
export function renderBlogSceneSvg({ slug, title = "", motif, width = 1200, height = 675, colors }) {
	if (colors) C = paletteFromKit(colors);
  if (typeof slug !== "string" || !/^[a-z0-9][a-z0-9-]*$/u.test(slug)) throw new TypeError("slug must be a lowercase URL slug");
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) throw new TypeError("width and height must be positive integers");
  const chosen = motif ?? pickMotif({ slug, title });
  if (!Object.hasOwn(MOTIFS, chosen)) throw new TypeError(`unknown motif: ${chosen}`);
  const b = builder();
  MOTIFS[chosen](b, seededRandom(`${SCENE_VERSION}:${slug}`));
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${SCENE_WIDTH} ${SCENE_HEIGHT}" preserveAspectRatio="xMidYMid slice">`,
    `<rect width="${SCENE_WIDTH}" height="${SCENE_HEIGHT}" fill="${C.ink}"/>`,
    // Motifs are drawn at 1:1 and enlarged about the centre so they hold up on a small card.
    `<g transform="translate(480 275) scale(${SCENE_SCALE}) translate(-480 -275)">`,
    ...b.parts,
    "</g></svg>",
  ].join("");
}
