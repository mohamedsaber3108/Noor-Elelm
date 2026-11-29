#!/usr/bin/env node
/**
 * Build exposure check (NOOR-U3-03, matrix U3-35). Run after a build: `node scripts/check-build-exposure.mjs [dir]`
 * (package.json: `pnpm check:exposure`, default dir dist/client = what the browser can download).
 * Fails (exit 1) when the client output holds:
 *   - a source map (*.map file, or a sourceMappingURL comment in a script or style file);
 *   - the NAME of a secret environment variable (names from .env.example that look secret, plus the fixed list below);
 *   - a private key block;
 *   - a text file bigger than 8 MB (it cannot be read here, so it fails by name). Binary files (images, fonts) are not read.
 * Exit 0: clean. Exit 2: the folder does not exist (build first). Plain node, no dependency. It reads names only, never values.
 * shortcut: names are matched as whole words in text files; a minified bundle that renames strings would hide a name.
 * Upgrade with a scan for the secret VALUES from the build environment if that ever matters.
 */
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { dirname, extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Secret names that must never appear in client output, even if .env.example does not list them. */
export const BASELINE_SECRET_NAMES = ["MFA_SECRET_KEY"];
const SECRET_LOOKING = /(SECRET|TOKEN|PASSWORD|PRIVATE_KEY|API_KEY|MFA_KEY)/;
const BINARY = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp", ".avif", ".ico", ".woff", ".woff2", ".ttf", ".otf", ".eot", ".mp3", ".mp4", ".wasm", ".zip", ".gz", ".br"]);
const SCRIPT_OR_STYLE = new Set([".js", ".mjs", ".cjs", ".css"]);
const MAX_BYTES = 8 * 1024 * 1024;

/** Names (KEY= or # KEY= lines) in an .env.example text that look like secrets, plus the baseline. */
export function secretNamesFrom(envExampleText) {
  const names = new Set(BASELINE_SECRET_NAMES);
  for (const m of envExampleText.matchAll(/^\s*#?\s*([A-Z][A-Z0-9_]{2,})=/gm)) if (SECRET_LOOKING.test(m[1])) names.add(m[1]);
  return [...names];
}

function* walk(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else yield p;
  }
}

/** Returns [{ file, kind, detail }]. kind: source-map | map-comment | secret-name | private-key. */
export function scan(dir, secretNames = BASELINE_SECRET_NAMES) {
  const findings = [];
  for (const file of walk(dir)) {
    const rel = relative(dir, file).split("\\").join("/");
    const ext = extname(file).toLowerCase();
    if (ext === ".map") { findings.push({ file: rel, kind: "source-map", detail: "source map file" }); continue; }
    if (BINARY.has(ext)) continue;
    // A file too big to read is a failure, not a pass: it could hold anything. Name it so someone can look.
    if (statSync(file).size > MAX_BYTES) { findings.push({ file: rel, kind: "oversize-file", detail: `bigger than ${MAX_BYTES / 1024 / 1024} MB, so it could not be scanned` }); continue; }
    const text = readFileSync(file, "latin1");
    if (SCRIPT_OR_STYLE.has(ext) && /[#@]\s*sourceMappingURL=/.test(text)) findings.push({ file: rel, kind: "map-comment", detail: "sourceMappingURL comment" });
    for (const name of secretNames) if (new RegExp(`\\b${name}\\b`).test(text)) findings.push({ file: rel, kind: "secret-name", detail: name });
    if (/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(text)) findings.push({ file: rel, kind: "private-key", detail: "private key block" });
  }
  return findings;
}

function main() {
  const dir = resolve(process.argv[2] ?? "dist/client");
  if (!existsSync(dir) || !statSync(dir).isDirectory()) {
    console.error(`check-build-exposure: folder not found: ${dir}\nBuild first (pnpm build), then run this check on the client output.`);
    return 2;
  }
  const envFile = join(dirname(fileURLToPath(import.meta.url)), "..", ".env.example");
  const names = secretNamesFrom(existsSync(envFile) ? readFileSync(envFile, "utf8") : "");
  const findings = scan(dir, names);
  if (findings.length === 0) { console.log(`check-build-exposure: OK, nothing exposed in ${dir}`); return 0; }
  console.error(`check-build-exposure: FAILED, ${findings.length} problem(s) in ${dir}`);
  for (const f of findings) console.error(`  [${f.kind}] ${f.file}: ${f.detail}`);
  console.error("Fix: turn off source maps for the production build, and keep secrets in server code and Worker variables only.");
  return 1;
}

// Run main() unless this file is only imported. Both paths go through realpath, so a run through a symlink still scans.
function isMainModule() {
  if (!process.argv[1]) return false;
  try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
}
if (isMainModule()) process.exitCode = main();
