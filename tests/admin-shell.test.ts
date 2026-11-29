import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ADMIN_NAV, STATE_TEXT, envBanner, visibleNav } from "@/lib/admin-shell";

// Source and logic tests (no browser runner here), same style as reset-pages-labels.test.ts.
const read = (f: string) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const hrefs = (role: string | null) => visibleNav(role).map((i) => i.href);

describe("AdminState texts", () => {
  for (const [kind, text] of Object.entries(STATE_TEXT)) {
    it(`${kind} is Arabic only`, () => {
      expect(text).toMatch(/[\u0600-\u06FF]/);
      expect(text).not.toMatch(/[A-Za-z]/);
    });
  }
  it("error shows no number, so a failed query never looks like zero", () => {
    expect(STATE_TEXT.error).not.toMatch(/[0-9\u0660-\u0669]/);
  });
  it("AdminState renders each state from STATE_TEXT", () => {
    const src = read("components/admin-state.tsx");
    expect(src).toContain("STATE_TEXT[kind]");
    for (const k of ["loading", "empty", "error", "stale"]) expect(src).toContain(`kind === '${k}'`);
  });
});

describe("nav by role", () => {
  it("shows nothing without a role or for a learner", () => {
    expect(hrefs(null)).toEqual([]);
    expect(hrefs("learner")).toEqual([]);
    expect(hrefs("not-a-role")).toEqual([]);
  });
  it("hides users, audit and settings from editorial roles", () => {
    const h = hrefs("reviewer");
    expect(h).toContain("/admin/editorial");
    expect(h).toContain("/admin/corrections");
    expect(h).toContain("/admin/infographics");
    for (const p of ["/admin/users", "/admin/audit", "/admin/settings"]) expect(h).not.toContain(p);
  });
  it("shows every link to an admin", () => {
    expect(hrefs("admin")).toEqual(ADMIN_NAV.map((i) => i.href));
  });
  it("has the content link (ADM-04), shown to editorial roles and admin, hidden from learners", () => {
    expect(ADMIN_NAV.find((i) => i.href === "/admin/content")?.permission).toBe("content.edit");
    expect(hrefs("reviewer")).toContain("/admin/content");
    expect(hrefs("admin")).toContain("/admin/content");
    expect(hrefs("learner")).not.toContain("/admin/content");
  });
  it("labels are Arabic only", () => {
    for (const i of ADMIN_NAV) expect(i.label).not.toMatch(/[A-Za-z]/);
  });
});

describe("environment banner", () => {
  it("is hidden in production and when unknown", () => {
    expect(envBanner("production")).toBeNull();
    expect(envBanner(null)).toBeNull();
    expect(envBanner("")).toBeNull();
  });
  it("shows Arabic text elsewhere", () => {
    for (const e of ["staging", "development", "other"]) {
      const t = envBanner(e) ?? "";
      expect(t).toMatch(/[\u0600-\u06FF]/);
      expect(t).not.toMatch(/[A-Za-z]/);
    }
  });
});

describe("every admin page uses AdminShell", () => {
  for (const f of ["admin-editorial", "admin-users", "admin-audit", "admin-settings", "editorial", "visual-production-queue"]) {
    it(f, () => {
      const src = read(`components/${f}.tsx`);
      expect(src).toContain("<AdminShell>");
      expect(src).not.toContain('className="admin-nav"');
      expect(src).not.toContain("admin-correction-link");
    });
  }
});

describe("editorial and corrections pages", () => {
  for (const f of ["editorial", "corrections"]) {
    it(`${f} shows AdminState error on a failed fetch and keeps numbers out of the source`, () => {
      const src = read(`components/${f}.tsx`);
      expect(src).toContain('<AdminState kind="error"');
      expect(src).toContain('<AdminState kind="loading"');
      expect(src).not.toMatch(/[\u0660-\u0669\u06F0-\u06F9]{2,}|<b>[\u0660-\u0669]/);
      expect(src).not.toContain("3337");
    });
  }
  it("denied only on 401 and 403 in the corrections inbox and the queue", () => {
    expect(read("components/corrections.tsx")).toMatch(/r\.status===401\|\|r\.status===403/);
    expect(read("components/visual-production-queue.tsx")).toMatch(/r\.status===401\|\|r\.status===403/);
  });
  it("the shell hides the nav while MFA is required", () => {
    const src = read("components/admin-shell.tsx");
    expect(src).toContain("user?.mfa === 'required'");
    expect(src).toContain("who.mfa ? [] :");
  });
  it("the three admin pages show Arabic only (no English span)", () => {
    for (const f of ["admin-editorial", "admin-settings", "admin-audit"]) expect(read(`components/${f}.tsx`)).not.toContain('lang="en"');
  });
});

describe("new components", () => {
  it("have no negative letter-spacing", () => {
    for (const f of ["components/admin-shell.tsx", "components/admin-state.tsx"]) expect(read(f)).not.toMatch(/letterSpacing:\s*['"]?-|letter-spacing:\s*-/);
  });
  it("users page never turns a missing stat into 0", () => {
    expect(read("components/admin-users.tsx")).not.toContain("?? 0)");
  });
});
