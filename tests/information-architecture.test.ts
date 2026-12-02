import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Matrix F09: the information architecture doc stays true to the routes and the nav in the code.
const read = (f: string) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const doc = read("docs/INFORMATION_ARCHITECTURE.md");
const pages = read("docs/routes-inventory.csv").split("\n").slice(1).map((l) => l.split(",")).filter((c) => c[1] === "page").map((c) => c[0]);
const section = (h: string) => doc.slice(doc.indexOf("## " + h), doc.indexOf("\n## ", doc.indexOf("## " + h) + 3));
const codes = (s: string) => [...s.matchAll(/`(\/[^`]*)`/g)].map((m) => m[1]);

describe("information architecture doc (F09)", () => {
  it("puts every page of the inventory in exactly one group, and names no other page", () => {
    expect(pages.length).toBeGreaterThanOrEqual(50);
    const grouped = section("Groups").split("\n").filter((l) => /^\| [A-Z]/.test(l) && !l.startsWith("| group")).flatMap((l) => codes(l));
    expect([...grouped].sort()).toEqual([...pages].sort());
  });
  it("lists the header nav in the same order as components/experience.tsx", () => {
    const src = read("components/experience.tsx");
    const nav = [.../const pages=\[(.*?)\];/.exec(src)![1].matchAll(/\['(\/[^']*)','([^']*)'\]/g)].map((m) => [m[1], m[2]]);
    expect(nav.length).toBe(6);
    const rows = section("Navigation").split("\n").filter((l) => /^\| `\//.test(l)).map((l) => { const c = l.split("|").map((x) => x.trim()); return [c[1].replace(/`/g, ""), c[2]]; });
    expect(rows).toEqual(nav);
  });
  it("lists the admin side nav in the same order as lib/admin-shell.ts", () => {
    const shell = [...read("lib/admin-shell.ts").matchAll(/\{ href: "(\/admin[^"]*)"/g)].map((m) => m[1]);
    const line = section("Navigation").split("\n").find((l) => l.startsWith("Admin side nav"))!;
    expect(codes(line)).toEqual(shell);
  });
  it("closes the doc-step gaps: /start and /search in the footer, /start in the phone menu, the admin link labelled for the team, /tafsir/[n] an alias", () => {
    const src = read("components/experience.tsx");
    const explore = src.slice(src.indexOf("<h4>استكشف</h4>"), src.indexOf("<h4>المشروع</h4>"));
    expect(explore).toContain('<Link href="/start">');
    expect(explore).toContain('<Link href="/search">');
    expect(src).toContain('<Link href="/admin">مساحة التحرير (لفريق التحرير)</Link>');
    expect(src).toContain("parts[0]==='quran'||parts[0]==='tafsir')page=<SurahDetail");
    const detail = read("components/scripture.tsx");
    const body = detail.slice(detail.indexOf("export function SurahDetail"));
    expect(body.slice(body.indexOf("return <main"))).not.toMatch(/\btafsir\b/); // the flag draws nothing different
  });
  it("every alias draws the same page as its main route in the route switch", () => {
    const sw = read("components/experience.tsx");
    const rows = section("Aliases").split("\n").filter((l) => /^\| `\//.test(l)).map((l) => codes(l));
    expect(rows.length).toBe(5);
    for (const [alias, main] of rows) {
      expect(pages, alias).toContain(alias);
      expect(sw, alias).toContain("path==='" + main + "'||path==='" + alias + "'");
    }
  });
  it("lists the footer links in the same order as the footer in components/experience.tsx", () => {
    const src = read("components/experience.tsx");
    const footer = src.slice(src.indexOf("footer-top"), src.indexOf("footer-bottom"));
    const hrefs = [...footer.matchAll(/<Link href="(\/[^"]*)">/g)].map((m) => m[1]);
    expect(hrefs.length).toBe(18);
    const line = section("Navigation").split("\n").find((l) => l.startsWith("Footer columns"))!;
    expect(codes(line)).toEqual(hrefs);
  });
  it("the phone menu has the header items, then /start and /dashboard, as the doc says", () => {
    const src = read("components/experience.tsx");
    const panel = src.slice(src.indexOf("mobile-panel"), src.indexOf("</nav>", src.indexOf("mobile-panel")));
    expect(panel).toContain("pages.map(");
    expect([...panel.matchAll(/href="(\/[^"]*)"/g)].map((m) => m[1])).toEqual(["/start", "/dashboard"]);
    expect(section("Navigation")).toContain("The phone menu shows the six header items, then `/start`");
  });
});
