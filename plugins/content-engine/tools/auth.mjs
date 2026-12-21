#!/usr/bin/env node
// DataForSEO credentials. Run by the user in their own terminal so the password never enters the chat.
//   node tools/auth.mjs set [dataforseo|google|wordpress|ghost|webflow|beehiiv]   prompts (hidden) and stores in the macOS Keychain
//   node tools/auth.mjs status                     says where credentials come from, never prints them
//   node tools/auth.mjs clear [dataforseo|google|wordpress|ghost|webflow|beehiiv]
// Google: GOOGLE_API_KEY in the environment, or the Keychain entry, is used for image generation.
// Environment variables win: DATAFORSEO_LOGIN and DATAFORSEO_PASSWORD (the API password from
// https://app.dataforseo.com/api-access, which is not the account password).
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline/promises";

const SERVICE = "content-engine-dataforseo";
const home = () => process.env.CONTENT_ENGINE_HOME ?? join(homedir(), ".content-engine");
const loginFile = () => join(home(), "dataforseo-login.json");

/** Returns { login, password, source } or null. Never logs the secret. */
export function dataForSeoCredentials() {
	const { DATAFORSEO_LOGIN: login, DATAFORSEO_PASSWORD: password } = process.env;
	if (login && password) return { login, password, source: "environment" };
	if (process.platform === "darwin" && existsSync(loginFile())) {
		const stored = JSON.parse(readFileSync(loginFile(), "utf8")).login;
		const r = spawnSync("security", ["find-generic-password", "-s", SERVICE, "-a", stored, "-w"], { encoding: "utf8" });
		if (r.status === 0 && r.stdout.trim()) return { login: stored, password: r.stdout.replace(/\n$/u, ""), source: "keychain" };
	}
	return null;
}

const CMS = ["wordpress", "ghost", "webflow", "beehiiv"];
const cmsService = (a) => `content-engine-cms-${a}`;
/** Returns { value, source } or null. Env: CONTENT_ENGINE_<ADAPTER>_CREDENTIAL. Never logs the value. */
export function cmsCredential(adapter) {
	const env = process.env[`CONTENT_ENGINE_${adapter.toUpperCase()}_CREDENTIAL`]?.trim();
	if (env) return { value: env, source: "environment" };
	if (process.platform === "darwin") {
		const r = spawnSync("security", ["find-generic-password", "-s", cmsService(adapter), "-a", "credential", "-w"], { encoding: "utf8" });
		if (r.status === 0 && r.stdout.trim()) return { value: r.stdout.replace(/\n$/u, ""), source: "keychain" };
	}
	return null;
}
async function setCms(adapter) {
	if (process.platform !== "darwin") throw new Error(`Keychain storage is macOS only. Set CONTENT_ENGINE_${adapter.toUpperCase()}_CREDENTIAL in your environment instead.`);
	if (!process.stdin.isTTY) throw new Error("Run this in your own terminal, not through Claude, so the credential stays out of the conversation.");
	console.log(`\`security\` asks for the ${adapter} credential (hidden). Format: wordpress user:application-password, ghost id:secret, webflow and beehiiv the API token.`);
	execFileSync("security", ["add-generic-password", "-U", "-s", cmsService(adapter), "-a", "credential", "-w"], { stdio: "inherit" });
	console.log("Saved.");
}

const GOOGLE_SERVICE = "content-engine-google";
/** Returns { key, source } or null. Never logs the key. */
export function googleApiKey() {
	const env = process.env.GOOGLE_API_KEY?.trim();
	if (env) return { key: env, source: "environment" };
	if (process.platform === "darwin") {
		const r = spawnSync("security", ["find-generic-password", "-s", GOOGLE_SERVICE, "-a", "api-key", "-w"], { encoding: "utf8" });
		if (r.status === 0 && r.stdout.trim()) return { key: r.stdout.replace(/\n$/u, ""), source: "keychain" };
	}
	return null;
}

/** The value for an Authorization header. DataForSEO uses HTTP Basic: base64(login:password), sent in the header only. */
export const basicAuth = ({ login, password }) => `Basic ${Buffer.from(`${login}:${password}`).toString("base64")}`;

async function setGoogle() {
	if (process.platform !== "darwin") throw new Error("Keychain storage is macOS only. Set GOOGLE_API_KEY in your environment instead.");
	if (!process.stdin.isTTY) throw new Error("Run this in your own terminal, not through Claude, so the key stays out of the conversation.");
	console.log("`security` asks for your Google AI API key (hidden).");
	execFileSync("security", ["add-generic-password", "-U", "-s", GOOGLE_SERVICE, "-a", "api-key", "-w"], { stdio: "inherit" });
	console.log("Saved.");
}

async function set() {
	if (process.platform !== "darwin") throw new Error("Keychain storage is macOS only. Set DATAFORSEO_LOGIN and DATAFORSEO_PASSWORD in your environment instead.");
	if (!process.stdin.isTTY) throw new Error("Run this in your own terminal, not through Claude, so the password stays out of the conversation.");
	const rl = createInterface({ input: process.stdin, output: process.stdout });
	const login = (await rl.question("DataForSEO API login (your account email): ")).trim();
	rl.close();
	if (!login) throw new Error("A login is required.");
	console.log("Next, `security` asks for the API password (hidden). Use the API password from app.dataforseo.com/api-access.");
	execFileSync("security", ["add-generic-password", "-U", "-s", SERVICE, "-a", login, "-w"], { stdio: "inherit" });
	mkdirSync(dirname(loginFile()), { recursive: true });
	writeFileSync(loginFile(), `${JSON.stringify({ login })}\n`);
	chmodSync(loginFile(), 0o600);
	console.log("Saved. Run `node tools/auth.mjs status` to confirm.");
}

function clear(which) {
	if (CMS.includes(which)) { spawnSync("security", ["delete-generic-password", "-s", cmsService(which), "-a", "credential"]); console.log(`Cleared the stored ${which} credential.`); return; }
	if (which === "google") { spawnSync("security", ["delete-generic-password", "-s", GOOGLE_SERVICE, "-a", "api-key"]); console.log("Cleared the stored Google API key."); return; }
	if (process.platform === "darwin" && existsSync(loginFile())) {
		const stored = JSON.parse(readFileSync(loginFile(), "utf8")).login;
		spawnSync("security", ["delete-generic-password", "-s", SERVICE, "-a", stored]);
		rmSync(loginFile());
	}
	console.log("Cleared stored DataForSEO credentials. Environment variables are untouched.");
}

if (import.meta.url === `file://${process.argv[1]}`) {
	try {
		const cmd = process.argv[2];
		const which = process.argv[3] ?? "dataforseo";
		if (cmd === "set") await (CMS.includes(which) ? setCms(which) : which === "google" ? setGoogle() : set());
		else if (cmd === "clear") clear(which);
		else if (cmd === "status") {
			const c = dataForSeoCredentials(), g = googleApiKey();
			console.log(c ? `DataForSEO credentials found in the ${c.source} (login ${c.login.replace(/(.).*(@.*)?$/u, "$1***$2")}).` : "No DataForSEO credentials. Run `node tools/auth.mjs set dataforseo` in your terminal.");
			console.log(g ? `Google API key found in the ${g.source}.` : "No Google API key. Run `node tools/auth.mjs set google` in your terminal.");
			for (const a of CMS) { const x = cmsCredential(a); if (x) console.log(`${a} credential found in the ${x.source}.`); }
			process.exitCode = c || g ? 0 : 1;
		} else throw new Error("usage: auth.mjs <set|status|clear> [dataforseo|google|wordpress|ghost|webflow|beehiiv]");
	} catch (error) {
		console.error(error.message);
		process.exitCode = 1;
	}
}
