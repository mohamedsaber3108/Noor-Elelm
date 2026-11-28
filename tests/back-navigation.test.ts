import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Source check (no browser runner here). Every page change must be a real full-page link, so the
// browser's own Back works. These pin away the usual causes of a broken Back button.
const dir = new URL("../components/", import.meta.url);
const files = readdirSync(dir).filter(f => f.endsWith(".tsx") || f.endsWith(".ts"));
const read = (f: string) => readFileSync(new URL(f, dir), "utf8");

describe("browser Back", () => {
  it("links are plain anchors with no click handler that stops the browser", () => {
    expect(read("full-page-link.tsx")).toMatch(/return <a \{\.\.\.props\} \/>/);
    expect(read("full-page-link.tsx")).not.toContain("preventDefault");
    expect(read("learning.tsx")).not.toMatch(/<Link[^>]*onClick=\{[^}]*preventDefault/);
  });
  it("no component uses a client router, pushState, popstate or pageshow", () => {
    for (const f of files) {
      expect(read(f), f).not.toMatch(/useRouter|router\.(push|replace|back)|history\.pushState|popstate|pageshow|beforeunload/);
    }
  });
  it("only the reset page may call replaceState (it removes the token from the address bar)", () => {
    expect(files.filter(f => /history\.replaceState/.test(read(f)))).toEqual(["reset-pages.tsx"]);
  });
});

// Redirects the user did not ask for must replace the history entry, or Back bounces straight into them again.
describe("browser Back: automatic redirects replace the entry", () => {
  it("header sends MFA-pending staff to /mfa with replace", () => {
    const s = read("experience.tsx");
    expect(s).toContain("window.location.replace('/mfa')");
    expect(s).not.toContain("window.location.assign('/mfa')");
  });
  it("sign-in sends the user on with replace, so Back skips the filled-in form", () => {
    const s = read("auth-page.tsx");
    expect(s).toContain("window.location.replace(d.mfa === 'required'");
    expect(s).not.toContain("window.location.assign(");
  });
  it("an ended staff session goes to /login with replace", () => {
    const s = read("staff-session-notice.tsx");
    expect(s).toContain("window.location.replace('/login')");
    expect(s).not.toMatch(/location\.href\s*=(?!=)/);
  });
  it("MFA success replaces /mfa; account delete keeps assign", () => {
    expect(read("mfa-page.tsx")).toContain("window.location.replace(returnTarget())");
    expect(read("account-page.tsx")).toContain("window.location.assign('/')");
  });
});
