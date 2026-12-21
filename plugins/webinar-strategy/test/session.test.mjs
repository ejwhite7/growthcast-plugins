import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseImport } from "../studio/model.mjs";

const cli = fileURLToPath(new URL("../tools/session.mjs", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "ws-session-"));
const run = (...a) => spawnSync(process.execPath, [cli, ...a], { encoding: "utf8" });

test("new writes a session export the studio imports, and refuses to overwrite", () => {
	const out = join(dir, "q1.session.json");
	assert.equal(execFileSync(process.execPath, [cli, "new", "Q1 pipeline webinar", "--out", out], { encoding: "utf8" }).trim(), out);
	const r = parseImport(readFileSync(out, "utf8"));
	assert.equal(r.ok, true);
	assert.equal(r.sessions[0].event.internalName, "Q1 pipeline webinar");
	assert.equal(run("new", "again", "--out", out).status, 1);
});

test("check reports readiness for a good file and errors for a foreign one", () => {
	const out = join(dir, "check.session.json");
	run("new", "Check me", "--out", out);
	const good = run("check", out);
	assert.equal(good.status, 0);
	const g = JSON.parse(good.stdout);
	assert.equal(g.ok, true);
	assert.ok(g.sessions[0].total > 0 && g.sessions[0].blockers > 0);
	const bad = join(dir, "bad.json");
	writeFileSync(bad, '{"x":1}');
	const b = run("check", bad);
	assert.equal(b.status, 1);
	assert.equal(JSON.parse(b.stdout).ok, false);
});
