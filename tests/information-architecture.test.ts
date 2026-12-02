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
    const rows = section("Navigation today").split("\n").filter((l) => /^\| `\//.test(l)).map((l) => { const c = l.split("|").map((x) => x.trim()); return [c[1].replace(/`/g, ""), c[2]]; });
    expect(rows).toEqual(nav);
  });
  it("lists the admin side nav in the same order as lib/admin-shell.ts", () => {
    const shell = [...read("lib/admin-shell.ts").matchAll(/\{ href: "(\/admin[^"]*)"/g)].map((m) => m[1]);
    const line = section("Navigation today").split("\n").find((l) => l.startsWith("Admin side nav"))!;
    expect(codes(line)).toEqual(shell);
  });
  it("every alias is a page in the inventory", () => {
    for (const p of codes(section("Aliases"))) expect(pages, p).toContain(p);
  });
});
