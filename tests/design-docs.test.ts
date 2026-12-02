import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Matrix S05: the design docs stay true to the code they describe.
const read = (f: string) => readFileSync(new URL("../" + f, import.meta.url), "utf8");

describe("design docs", () => {
  it("DATA_MODEL.md lists every table in db/schema.ts and every migration", () => {
    const doc = read("docs/DATA_MODEL.md");
    const tables = [...read("db/schema.ts").matchAll(/sqliteTable\(\s*"([a-z_]+)"/g)].map((m) => m[1]);
    expect(tables.length).toBeGreaterThanOrEqual(25);
    for (const t of tables) expect(doc, t).toContain("| `" + t + "` |");
    const migrations = readdirSync(new URL("../drizzle/", import.meta.url)).filter((f) => f.endsWith(".sql"));
    for (const f of migrations) expect(doc, f).toContain("`" + f + "`");
  });
  it("ADOPTION_CHECKLIST.md lists every runtime dependency and keeps the 7-day release age", () => {
    const doc = read("docs/ADOPTION_CHECKLIST.md");
    const deps = Object.keys(JSON.parse(read("package.json")).dependencies as Record<string, string>);
    for (const d of deps) expect(doc, d).toContain("| `" + d + "` |");
    expect(read("pnpm-workspace.yaml")).toMatch(/^minimumReleaseAge: 10080$/m);
    expect(doc).toContain("minimumReleaseAge: 10080");
  });
  it("OPEN_DECISIONS.md keeps payments off and names each blocked row", () => {
    const doc = read("docs/OPEN_DECISIONS.md");
    for (const row of ["A17", "A18", "A19", "O19-10b", "O19-10c", "O19-11d", "F08", "F15", "F17", "S09", "O19-14b", "O19-13d"]) expect(doc, row).toContain("| " + row);
    expect(doc).toContain("`PAYMENTS_ENABLED` stays off");
  });
});
