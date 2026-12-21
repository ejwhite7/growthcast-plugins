#!/usr/bin/env node
// Bundles opentype.js (MIT) into tools/vendor/opentype.mjs so type can be drawn as outlines with no install step.
//   node scripts/build-vendor.mjs --from <node_modules folder with opentype.js> [--esbuild <path to an esbuild binary>]
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const i = process.argv.indexOf("--from");
const nm = resolve(i > 0 ? process.argv[i + 1] : "node_modules");
const e = process.argv.indexOf("--esbuild");
const esbuild = e > 0 ? resolve(process.argv[e + 1]) : join(nm, ".bin/esbuild");
const plugin = resolve(import.meta.dirname, "..");
const pkg = JSON.parse(readFileSync(join(nm, "opentype.js/package.json"), "utf8"));
const out = join(plugin, "tools/vendor/opentype.mjs");
execFileSync(esbuild, [join(nm, "opentype.js"), "--bundle", "--platform=node", "--format=esm", "--target=node22", `--outfile=${out}`, `--banner:js=/* opentype.js ${pkg.version}, MIT License, https://github.com/opentypejs/opentype.js */`], { stdio: "inherit" });
const sha = createHash("sha256").update(readFileSync(out)).digest("hex");
writeFileSync(join(plugin, "tools/vendor/opentype.lock.json"), `${JSON.stringify({ package: "opentype.js", version: pkg.version, license: pkg.license, bundleSha256: sha }, null, "\t")}\n`);
console.log(`opentype.js ${pkg.version} -> tools/vendor/opentype.mjs`);
