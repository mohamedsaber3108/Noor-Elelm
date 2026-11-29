import { existsSync, readdirSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NOINDEX_PAGE_PREFIXES, PRIVATE_API_PREFIXES, isNoindex, isPrivateApi, sensitiveHeaders } from "../lib/response-headers";

// NOOR-U3-03 (U3-35, U3-39): private responses are "private, no-store", admin and personal pages are noindex, robots.txt keeps
// crawlers out, no upload route exists. The route list comes from docs/routes-inventory.csv.
// The handler stand-in answers with a PUBLIC cache header, so a pass proves the worker overrides what a route set.
const h = vi.hoisted(() => ({ mode: "plain" as "plain" | "cookies" | "redirect" }));
vi.mock("vinext/server/fetch-handler", () => ({
  default: {
    fetch: async () => {
      if (h.mode === "cookies") {
        const headers = new Headers({ "Cache-Control": "public, max-age=30" });
        headers.append("Set-Cookie", "nai_session=abc; Path=/; HttpOnly; Secure; SameSite=Lax");
        headers.append("Set-Cookie", "other=1; Path=/");
        return new Response("ok", { headers });
      }
      if (h.mode === "redirect") return new Response(null, { status: 302, headers: { Location: "/login?return_to=%2Fadmin" } });
      return new Response("ok", { headers: { "Cache-Control": "public, max-age=30" } });
    },
  },
}));
vi.mock("../lib/connector-context", () => ({ runWithConnectorBinding: (_b: unknown, fn: () => unknown) => fn() }));
afterEach(() => { vi.unstubAllEnvs(); h.mode = "plain"; });

const read = (p: string) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const rows = read("docs/routes-inventory.csv").split("\n").filter((l) => l.trim()).slice(1).map((l) => {
  const c = l.split(",");
  return { path: c[0], kind: c[1], methods: c[2], auth: c[4] };
});
const apiRows = rows.filter((r) => r.kind === "api");
const pageRows = rows.filter((r) => r.kind === "page");
const concrete = (p: string) => p.replace("[action]", "session");

async function responseFor(path: string, method = "GET") {
  vi.stubEnv("DEV", false);
  const { default: worker } = await import("../worker/index");
  return (worker as unknown as { fetch: (r: Request, e: unknown, c: unknown) => Promise<Response> })
    .fetch(new Request("https://site.test" + path, { method }), {}, { props: {} });
}
const headersFor = async (path: string, method = "GET") => (await responseFor(path, method)).headers;

describe("the shared header helper", () => {
  it("sets private, no-store on private APIs and admin pages, and noindex on APIs and personal pages", () => {
    const h = new Headers({ "Cache-Control": "no-store" });
    sensitiveHeaders(h, "/api/me");
    expect(h.get("Cache-Control")).toBe("private, no-store");
    expect(h.get("X-Robots-Tag")).toBe("noindex, nofollow");
  });
  it("leaves public paths alone", () => {
    for (const p of ["/", "/explore", "/api/settings", "/api/health", "/api/archive", "/quran/1"]) {
      const h = new Headers({ "Cache-Control": "public, max-age=30" });
      sensitiveHeaders(h, p);
      expect(h.get("Cache-Control"), p).toBe("public, max-age=30");
    }
    expect(isPrivateApi("/api/settings")).toBe(false);
    expect(isNoindex("/explore")).toBe(false);
  });
  it("matches whole path segments: /administrator and /api-docs are not covered by accident", () => {
    expect(isNoindex("/administrator")).toBe(false);
    expect(isNoindex("/api-docs")).toBe(false);
    expect(isPrivateApi("/api/meet")).toBe(false);
    expect(isNoindex("/admin")).toBe(true);
    expect(isNoindex("/admin/users")).toBe(true);
    expect(isPrivateApi("/api/admin/users/export")).toBe(true);
  });
});

describe("responses through the worker", () => {
  it("every API route that is not public is private, no-store and noindex (from the inventory), whatever the route set", async () => {
    const targets = apiRows.filter((r) => r.auth !== "public");
    expect(targets.length).toBeGreaterThan(15);
    for (const r of targets) {
      const h = await headersFor(concrete(r.path));
      expect(h.get("cache-control"), r.path).toBe("private, no-store");
      expect(h.get("x-robots-tag"), r.path).toBe("noindex, nofollow");
    }
  });
  it("the sign-in and session routes under /api/auth are private even when the route is public", async () => {
    for (const r of apiRows.filter((x) => x.path.startsWith("/api/auth"))) expect((await headersFor(concrete(r.path), "POST")).get("cache-control"), r.path).toBe("private, no-store");
  });
  it("every private prefix is covered by at least one inventory route", () => {
    for (const p of PRIVATE_API_PREFIXES) expect(apiRows.some((r) => r.path === p || r.path.startsWith(p + "/")), p).toBe(true);
  });
  it("every admin page is noindex and private, and the home page and public pages are untouched", async () => {
    const admin = pageRows.filter((r) => r.path.startsWith("/admin"));
    expect(admin.length).toBeGreaterThan(5);
    for (const r of admin) {
      const h = await headersFor(r.path);
      expect(h.get("x-robots-tag"), r.path).toBe("noindex, nofollow");
      expect(h.get("cache-control"), r.path).toBe("private, no-store");
    }
    for (const p of ["/", "/explore", "/quran", "/methodology"]) {
      const h = await headersFor(p);
      expect(h.get("x-robots-tag"), p).toBeNull();
      expect(h.get("cache-control"), p).toBe("public, max-age=30");
    }
  });
  it("personal pages (account, MFA, dashboard, sign-in, reset) are noindex", async () => {
    for (const p of NOINDEX_PAGE_PREFIXES) expect((await headersFor(p)).get("x-robots-tag"), p).toBe("noindex, nofollow");
  });
  it("public API data keeps the cache header the route set", async () => {
    for (const p of ["/api/settings", "/api/health", "/api/archive"]) expect((await headersFor(p)).get("cache-control"), p).toBe("public, max-age=30");
  });
});

describe("odd paths", () => {
  it("encoded letters, repeated slashes, capitals and encoded slashes are matched like the plain path", () => {
    for (const p of ["/%61dmin", "/%61dmin/users", "/%41DMIN", "/ADMIN/users", "//admin", "//api/admin/users", "/api//admin", "/api%2Fadmin/users", "/admin/", "/\\admin"]) {
      const h = new Headers();
      sensitiveHeaders(h, p);
      expect(h.get("X-Robots-Tag"), p).toBe("noindex, nofollow");
    }
    for (const p of ["//api/admin/users", "/api//admin", "/api%2Fadmin/users", "/%61pi/me", "/API/ACCOUNT"]) {
      const h = new Headers({ "Cache-Control": "public, max-age=30" });
      sensitiveHeaders(h, p);
      expect(h.get("Cache-Control"), p).toBe("private, no-store");
    }
  });
  it("a broken escape does not throw and is matched as written", () => {
    expect(() => sensitiveHeaders(new Headers(), "/admin/%E0%A4%A")).not.toThrow();
    const h = new Headers();
    sensitiveHeaders(h, "/admin/%E0%A4%A");
    expect(h.get("X-Robots-Tag")).toBe("noindex, nofollow");
  });
  it("public look-alikes stay untouched", () => {
    for (const p of ["/%61dministrator", "//explore", "/api%2Dstuff", "/quran/1"]) {
      const h = new Headers();
      sensitiveHeaders(h, p);
      expect(h.get("X-Robots-Tag"), p).toBeNull();
    }
  });
  it("through the worker: /%61dmin and //api/admin/users get the private headers", async () => {
    const a = await headersFor("/%61dmin");
    expect([a.get("x-robots-tag"), a.get("cache-control")]).toEqual(["noindex, nofollow", "private, no-store"]);
    const b = await headersFor("//api/admin/users");
    expect([b.get("x-robots-tag"), b.get("cache-control")]).toEqual(["noindex, nofollow", "private, no-store"]);
  });
  it("correction pages are noindex but their shell keeps its cache header", async () => {
    const h = await headersFor("/corrections/abc");
    expect(h.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(h.get("cache-control")).toBe("public, max-age=30");
  });
});

describe("other headers survive", () => {
  it("both Set-Cookie headers and the CSP header are kept next to the private headers", async () => {
    h.mode = "cookies";
    const res = await responseFor("/api/auth/session");
    expect(res.headers.getSetCookie()).toEqual(["nai_session=abc; Path=/; HttpOnly; Secure; SameSite=Lax", "other=1; Path=/"]);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("content-security-policy-report-only")).toContain("default-src 'self'");
    for (const name of ["x-content-type-options", "x-frame-options", "referrer-policy", "permissions-policy", "strict-transport-security"]) expect(res.headers.get(name), name).toBeTruthy();
  });
  it("a redirect keeps its status and Location and still gets the private headers", async () => {
    h.mode = "redirect";
    const res = await responseFor("/admin/users");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/login?return_to=%2Fadmin");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
  });
});

describe("/api/archive?id= (the answer depends on who asks)", () => {
  const src = read("app/api/archive/route.ts");
  it("sets private, no-store and Vary: Cookie on both answers of the id branch", () => {
    expect(src).toContain("const perUser={'Cache-Control':'private, no-store',Vary:'Cookie'};");
    expect(src).toContain("restricted:true},{headers:perUser})");
    expect(src).toContain("restricted:false},{headers:perUser})");
  });
  it("the list answer keeps its own private cache header", () => {
    expect(src).toContain("{headers:{'Cache-Control':'private, max-age=30'}}");
  });
});

describe("robots.txt, sitemap and uploads", () => {
  const robots = read("public/robots.txt");
  const disallow = robots.split("\n").map((l) => l.trim()).filter((l) => l.startsWith("Disallow:")).map((l) => l.slice(9).trim());
  it("robots.txt applies to every crawler and disallows /admin and /api", () => {
    expect(robots).toMatch(/^User-agent: \*$/m);
    expect(disallow).toContain("/admin");
    expect(disallow).toContain("/api");
  });
  it("every noindex page prefix is disallowed", () => {
    for (const p of NOINDEX_PAGE_PREFIXES) expect(disallow, p).toContain(p);
  });
  it("robots.txt does not disallow the public pages", () => {
    for (const p of ["/", "/explore", "/quran", "/library"]) expect(disallow.some((d) => d === "/" || (p + "/").startsWith(d + "/")), p).toBe(false);
  });
  it("there is no sitemap with an /admin path (none exists today)", () => {
    for (const f of ["public/sitemap.xml", "app/sitemap.ts", "app/sitemap.js", "app/sitemap.tsx"]) {
      if (existsSync(new URL("../" + f, import.meta.url))) expect(read(f), f).not.toMatch(/\/admin/);
    }
  });
  it("no API route takes a file upload (U3-34 does not apply); the day one is added this test fails and the upload rules are due", () => {
    const dir = new URL("../app/api/", import.meta.url);
    const routes = (readdirSync(dir, { recursive: true }) as string[]).filter((f) => f.replace(/\\/g, "/").endsWith("route.ts"));
    expect(routes.length).toBeGreaterThan(20);
    for (const f of routes) expect(readFileSync(new URL(f, dir), "utf8"), f).not.toMatch(/formData\(|multipart\/form-data|File\b.*arrayBuffer/);
  });
});
