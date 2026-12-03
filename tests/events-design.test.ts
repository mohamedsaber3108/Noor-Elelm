import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// S03 step 1: the events design note stays true to the code it refers to, until the migration PR replaces it with tests of the real table.
const read = (f: string) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const doc = read("docs/EVENTS_DESIGN.md");

describe("events design note (S03, step 1)", () => {
  it("names the next migration, and that migration does not exist yet", () => {
    const next = "0015_events.sql";
    expect(doc).toContain("drizzle/" + next);
    const files = read("db/schema.ts"); // the table is not in the schema yet
    expect(files).not.toContain('sqliteTable("events"');
  });
  it("only the admin role holds audit.read today, as the note says", () => {
    const rbac = read("lib/rbac.ts");
    const editorial = /const EDITORIAL[^=]*= \[([\s\S]*?)\];/.exec(rbac)![1];
    expect(editorial).not.toContain("audit.read");
    expect(rbac).toMatch(/admin: ALL/);
    expect(doc).toContain("Only holders of `audit.read`. Today that is the `admin` role alone");
  });
  it("erase is by user_id, and the note says events join ERASE_TABLES", () => {
    const erase = read("lib/erase-user.ts");
    expect(erase).toContain("export const ERASE_TABLES");
    expect(erase).toContain("DELETE FROM ${t} WHERE user_id=?");
    expect(doc).toContain("`events` is added to `ERASE_TABLES`");
  });
  it("lists what is never stored: no IP, no email, no typed text, no visitor events", () => {
    for (const w of ["IP address", "user agent", "email", "any text a person typed", "A visitor who is not signed in writes no event at all"]) expect(doc, w).toContain(w);
    for (const col of ["id", "name", "at", "version", "user_id", "ref", "ok", "consent"]) expect(doc, col).toContain("| `" + col + "` |");
  });
  it("the privacy text today makes no promise about events (the migration PR adds one)", () => {
    expect(read("lib/privacy-text.ts")).not.toMatch(/events|أحداث/i);
  });
});
