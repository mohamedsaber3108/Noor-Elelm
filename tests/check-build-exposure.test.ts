import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

// NOOR-U3-03 (U3-35): scripts/check-build-exposure.mjs on a fake build folder in a temp dir.
const SCRIPT = fileURLToPath(new URL("../scripts/check-build-exposure.mjs", import.meta.url));
const made: string[] = [];
afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });

function fakeBuild(files: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), "noor-build-"));
  made.push(dir);
  for (const [name, text] of Object.entries(files)) {
    const p = join(dir, name);
    mkdirSync(join(p, ".."), { recursive: true });
    writeFileSync(p, text);
  }
  return dir;
}
const run = (dir: string) => spawnSync(process.execPath, [SCRIPT, dir], { encoding: "utf8" });
const CLEAN = { "assets/app.js": "console.log('hello');\n", "assets/app.css": "body{margin:0}\n", "index.html": "<html><body>ok</body></html>" };

describe("check-build-exposure.mjs", () => {
  it("exits 0 on a clean build folder", () => {
    const r = run(fakeBuild(CLEAN));
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("OK");
  });
  it("exits non-zero and names the file when a source map is present", () => {
    const r = run(fakeBuild({ ...CLEAN, "assets/app.js.map": "{}" }));
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("[source-map]");
    expect(r.stderr).toContain("assets/app.js.map");
    expect(r.stderr).toContain("FAILED");
  });
  it("fails on a sourceMappingURL comment even when the map file is not shipped", () => {
    const r = run(fakeBuild({ ...CLEAN, "assets/app.js": "console.log(1);\n//# sourceMappingURL=app.js.map\n" }));
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("[map-comment]");
  });
  it("fails when a secret variable name is in a client file, and says which", () => {
    const r = run(fakeBuild({ ...CLEAN, "assets/chunk.js": "const k = env.MFA_SECRET_KEY;" }));
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("[secret-name]");
    expect(r.stderr).toContain("MFA_SECRET_KEY");
  });
  it("does not flag a longer name that only contains a secret name, or a harmless name", () => {
    expect(run(fakeBuild({ ...CLEAN, "assets/a.js": "const x = 'NOT_MFA_SECRET_KEY_AT_ALL'; const y = 'TRUST_PROXY_HEADER';" })).status).toBe(0);
  });
  it("fails on a private key block", () => {
    const r = run(fakeBuild({ ...CLEAN, "assets/k.txt": "-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----" }));
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("[private-key]");
  });
  it("finds problems in nested folders and ignores binary files", () => {
    expect(run(fakeBuild({ ...CLEAN, "a/b/c/deep.js.map": "{}" })).status).toBe(1);
    expect(run(fakeBuild({ ...CLEAN, "img/logo.png": "MFA_SECRET_KEY" })).status).toBe(0);
  });
  it("exits 2 with a clear message when the folder does not exist", () => {
    const r = run(join(tmpdir(), "noor-build-does-not-exist-" + Date.now()));
    expect(r.status).toBe(2);
    expect(r.stderr).toContain("folder not found");
    expect(r.stderr).toContain("Build first");
  });
});

describe("run through a symlink, and big files", () => {
  it("still scans when started through a symlink to the script (a silent exit 0 would be a false pass)", () => {
    const dirty = fakeBuild({ ...CLEAN, "assets/app.js.map": "{}" });
    const clean = fakeBuild(CLEAN);
    const linkDir = mkdtempSync(join(tmpdir(), "noor-link-"));
    made.push(linkDir);
    const link = join(linkDir, "check-link.mjs");
    symlinkSync(SCRIPT, link);
    const bad = spawnSync(process.execPath, [link, dirty], { encoding: "utf8" });
    expect(bad.status).toBe(1);
    expect(bad.stderr).toContain("[source-map]");
    const good = spawnSync(process.execPath, [link, clean], { encoding: "utf8" });
    expect(good.status).toBe(0);
    expect(good.stdout).toContain("OK");
    const missing = spawnSync(process.execPath, [link, join(linkDir, "nope")], { encoding: "utf8" });
    expect(missing.status).toBe(2);
  });
  it("a text file over 8 MB fails and is named, instead of being skipped", () => {
    const dir = fakeBuild(CLEAN);
    writeFileSync(join(dir, "assets/huge.js"), Buffer.alloc(8 * 1024 * 1024 + 1, "a"));
    const r = run(dir);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("[oversize-file]");
    expect(r.stderr).toContain("assets/huge.js");
    expect(r.stderr).toContain("8 MB");
  });
  it("a file of exactly 8 MB is still read and scanned", () => {
    const dir = fakeBuild(CLEAN);
    writeFileSync(join(dir, "assets/edge.js"), Buffer.alloc(8 * 1024 * 1024, "a"));
    expect(run(dir).status).toBe(0);
    writeFileSync(join(dir, "assets/edge.js"), Buffer.concat([Buffer.alloc(8 * 1024 * 1024 - 20, "a"), Buffer.from(" MFA_SECRET_KEY ")]));
    const r = run(dir);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("[secret-name]");
  });
  it("a big binary file (an image) is not read and does not fail the check", () => {
    const dir = fakeBuild(CLEAN);
    writeFileSync(join(dir, "assets/photo.png"), Buffer.alloc(9 * 1024 * 1024, 1));
    expect(run(dir).status).toBe(0);
  });
});

describe("secret names", () => {
  it("come from .env.example lines that look secret, plus the fixed list", async () => {
    const modPath = SCRIPT;
    const mod = (await import(/* @vite-ignore */ modPath)) as { secretNamesFrom: (t: string) => string[]; BASELINE_SECRET_NAMES: string[] };
    const names = mod.secretNamesFrom("# note\nTRUST_PROXY_HEADER=\n# MAIL_API_KEY=\nSESSION_SECRET=abc\nAPP_ENV=production\n");
    expect(names).toEqual(expect.arrayContaining(["MFA_SECRET_KEY", "MAIL_API_KEY", "SESSION_SECRET"]));
    expect(names).not.toContain("TRUST_PROXY_HEADER");
    expect(names).not.toContain("APP_ENV");
    expect(mod.BASELINE_SECRET_NAMES).toContain("MFA_SECRET_KEY");
  });
});

describe("package.json", () => {
  it("has the check:exposure script pointing at the client output", async () => {
    const pkg = JSON.parse((await import("node:fs")).readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { scripts: Record<string, string> };
    expect(pkg.scripts["check:exposure"]).toBe("node scripts/check-build-exposure.mjs dist/client");
  });
});
