import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PLUGIN, goodBody, makeProject } from "./helpers.mjs";

const hook = (payload) => spawnSync(process.execPath, [join(PLUGIN, "tools/hook.mjs")], { input: JSON.stringify(payload), encoding: "utf8" });
const ce = (cwd, ...args) => spawnSync(process.execPath, [join(PLUGIN, "tools/ce.mjs"), ...args], { cwd, encoding: "utf8" });

test("hooks are silent outside an opted-in project", () => {
	const cwd = mkdtempSync(join(tmpdir(), "ce-none-"));
	for (const hook_event_name of ["PostToolUse", "PreToolUse", "Stop"]) {
		const r = hook({ hook_event_name, cwd, tool_name: "Bash", tool_input: { command: "publish", file_path: join(cwd, "a.md") } });
		assert.equal(r.status, 0); assert.equal(r.stdout, ""); assert.equal(r.stderr, "");
	}
});

test("PostToolUse: exit 2 with findings for a bad post, silent for a good one or other files", () => {
	const bad = makeProject({ post: goodBody().replace(/\[Start[^\n]*/u, "Bye.") });
	const r = hook({ hook_event_name: "PostToolUse", cwd: bad.root, tool_name: "Write", tool_input: { file_path: bad.file } });
	assert.equal(r.status, 2); assert.match(r.stderr, /profile\.cta/);
	const good = makeProject();
	assert.equal(hook({ hook_event_name: "PostToolUse", cwd: good.root, tool_name: "Edit", tool_input: { file_path: good.file } }).status, 0);
	assert.equal(hook({ hook_event_name: "PostToolUse", cwd: bad.root, tool_name: "Write", tool_input: { file_path: join(bad.root, "README.md") } }).status, 0);
});

test("PreToolUse: publish is denied without a matching approval, then asks a human once approved", () => {
	const { root, file } = makeProject();
	const call = { hook_event_name: "PreToolUse", cwd: root, tool_name: "mcp__cms__publish_post", tool_input: { slug: "test-post" } };
	const denied = JSON.parse(hook(call).stdout).hookSpecificOutput;
	assert.equal(denied.permissionDecision, "deny");
	ce(root, "approve", file, "--by", "Ed Editor");
	assert.equal(JSON.parse(hook(call).stdout).hookSpecificOutput.permissionDecision, "ask");
	assert.equal(hook({ ...call, tool_name: "mcp__cms__list_posts" }).stdout, "", "non-publish tools pass");
});

test("Stop: no git changes means no block", () => {
	const { root } = makeProject();
	assert.equal(hook({ hook_event_name: "Stop", cwd: root }).status, 0);
});

test("Stop: blocks while a changed post fails, and lets a clean one through", () => {
	const git = (cwd, ...a) => spawnSync("git", a, { cwd, encoding: "utf8" });
	const { root, file } = makeProject();
	git(root, "init", "-q"); git(root, "add", "-A"); git(root, "-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "init");
	assert.equal(hook({ hook_event_name: "Stop", cwd: root }).status, 0, "clean tree");
	writeFileSync(file, readFileSync(file, "utf8").replace(/\[Start[^\n]*/u, "Bye."));
	const r = hook({ hook_event_name: "Stop", cwd: root });
	assert.equal(r.status, 2); assert.match(r.stderr, /profile\.cta/);
	assert.equal(hook({ hook_event_name: "Stop", cwd: root, stop_hook_active: true }).status, 0, "never loops");
});
