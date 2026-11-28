import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import summaries from "@/data/archive-summaries.json";
import { isKnownRoute } from "@/lib/routes";
import { worlds } from "@/lib/worlds";

// U3-45 (source check, no browser): every page path in lib/routes.ts is accepted by isKnownRoute and has a branch in the
// route chain of components/experience.tsx that renders a real component, so no listed route falls through to Missing.
// shortcut: this does not render the pages (vitest runs in plain Node here). Upgrade to jsdom render checks with T05.
const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const routesSrc = read("lib/routes.ts");
const exp = read("components/experience.tsx");
const csv = read("docs/routes-inventory.csv");

/** The string literals inside `const staticRoutes = new Set([ ... ])`. */
const staticPaths = [...(routesSrc.match(/const staticRoutes = new Set\(\[([\s\S]*?)\]\)/)?.[1] ?? "").matchAll(/"(\/[^"]*)"/g)].map((m) => m[1]);
const chain = exp.slice(exp.indexOf("export default function Experience"));
const seg = (p: string) => p.split("/").filter(Boolean);

describe("static page routes", () => {
  it("finds the static route list", () => {
    expect(staticPaths.length).toBeGreaterThan(30);
    expect(new Set(staticPaths).size).toBe(staticPaths.length);
  });
  it("isKnownRoute accepts every static path", () => {
    for (const p of staticPaths) expect(isKnownRoute(seg(p)), p).toBe(true);
  });
  it("the route chain in experience.tsx has a branch for every static path", () => {
    for (const p of staticPaths) expect(chain, p).toContain(`path==='${p}'`);
  });
  it("every static path is in docs/routes-inventory.csv as a page", () => {
    const pages = new Set(csv.split("\n").map((l) => l.split(",")).filter((c) => c[1] === "page").map((c) => c[0]));
    for (const p of staticPaths) expect(pages.has(p), p).toBe(true);
  });
});

describe("dynamic page routes", () => {
  const slug = worlds[0].slug;
  const id = (summaries as { id: string }[])[0].id;
  it("isKnownRoute accepts the known dynamic paths and refuses unknown ones", () => {
    for (const p of [`/worlds/${slug}`, `/worlds/${slug}/chapters/1`, "/quran/1", "/quran/114", "/tafsir/2", "/mosques/al-azhar", "/tracks/family", `/archive/${id}`, `/infographic/${id}`, `/verify/${id}`, `/corrections/${id}`]) {
      expect(isKnownRoute(seg(p)), p).toBe(true);
    }
    for (const p of ["/worlds/nope", `/worlds/${slug}/chapters/0`, "/quran/0", "/quran/115", "/mosques/nope", "/tracks/nope", "/archive/nope", "/nope", "/admin/nope"]) {
      expect(isKnownRoute(seg(p)), p).toBe(false);
    }
  });
  it("the route chain has a branch for each dynamic family", () => {
    for (const first of ["worlds", "archive", "infographic", "verify", "quran", "tafsir", "mosques", "tracks"]) expect(chain, first).toContain(`parts[0]==='${first}'`);
    expect(chain).toContain("parts[0]==='corrections'&&parts[1]");
    expect(chain).toContain("parts[2]==='chapters'");
  });
  it("every dynamic family is in docs/routes-inventory.csv", () => {
    for (const p of ["/worlds/[slug]", "/worlds/[slug]/chapters/[n]", "/quran/[n]", "/tafsir/[n]", "/mosques/[slug]", "/tracks/[slug]", "/archive/[id]", "/corrections/[id]", "/infographic/[id]", "/verify/[id]"]) {
      expect(csv, p).toContain(`\n${p},page,`);
    }
  });
});

describe("the route chain renders real components", () => {
  const targets = [...chain.matchAll(/page=<([A-Z]\w*)/g)].map((m) => m[1]);
  const imported = new Set([...exp.matchAll(/import\s*\{([^}]*)\}\s*from/g)].flatMap((m) => m[1].split(",").map((s) => s.trim().split(/\s+as\s+/).pop()!)));
  it("every target is imported or defined in experience.tsx", () => {
    expect(targets.length).toBeGreaterThan(30);
    for (const name of new Set(targets)) {
      const defined = new RegExp(`function ${name}\\b`).test(exp) || imported.has(name);
      expect(defined, name).toBe(true);
    }
  });
  it("only the final else renders Missing, so no listed route can reach it", () => {
    expect(targets.filter((n) => n === "Missing")).toEqual(["Missing"]);
    expect(chain).toContain("else page=<Missing/>");
    expect(chain.indexOf("page=<Missing")).toBeGreaterThan(chain.lastIndexOf("else if("));
  });
});
