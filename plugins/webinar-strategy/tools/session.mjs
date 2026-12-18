// Session files for the Virtual Event Strategy studio, for work done in chat. The studio keeps its data in the browser,
// so Claude writes a session export (kind "session", version 1) that the user loads with the studio's Import button.
// Uses the studio's own model, so a file that passes `check` imports cleanly. Reads and writes only the files named;
// no network, no other side effects.
//
// Usage: node tools/session.mjs new "<internal name>" [--out file]   write a blank session export, print its path
//        node tools/session.mjs check <file>                         import check and readiness, as JSON
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { newSession, parseImport, readiness } from "../studio/model.mjs";
import { sessionExport } from "../studio/exports.mjs";

const args = process.argv.slice(2);
const flag = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const positional = args.filter((a, i) => !a.startsWith("--") && !(i > 0 && args[i - 1].startsWith("--")));
const [cmd, arg] = positional;
const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "session";

function fail(message, code = 1) {
	console.error(message);
	process.exit(code);
}

if (cmd === "new") {
	if (!arg) fail('Usage: node tools/session.mjs new "<internal name>" [--out file]', 2);
	const out = resolve(flag("--out") ?? `${slugify(arg)}.session.json`);
	if (existsSync(out)) fail(`${out} already exists; pass --out to write somewhere else.`);
	const exp = sessionExport(newSession(arg));
	writeFileSync(out, `${typeof exp === "string" ? exp : JSON.stringify(exp, null, 2)}\n`);
	console.log(out);
} else if (cmd === "check") {
	if (!arg) fail("Usage: node tools/session.mjs check <file>", 2);
	const r = parseImport(readFileSync(resolve(arg), "utf8"));
	if (!r.ok) {
		console.log(JSON.stringify({ ok: false, errors: r.errors }, null, 2));
		process.exit(1);
	}
	const sessions = r.sessions.map((s) => {
		const { checks, passed, total, blockers } = readiness(s);
		const open = checks.filter((c) => !c.ok).map(({ severity, tab, text }) => ({ severity, tab, text }));
		return { id: s.id, name: s.event.internalName, passed, total, blockers, open };
	});
	console.log(JSON.stringify({ ok: true, warnings: r.warnings ?? [], sessions }, null, 2));
} else {
	fail('Usage: node tools/session.mjs new "<internal name>" [--out file] | check <file>', 2);
}
