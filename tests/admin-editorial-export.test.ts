import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GET as dashboardGet } from "@/app/api/admin/editorial/route";
import { POST } from "@/app/api/admin/editorial/export/route";
import { EXPORT_TEXT } from "@/components/admin-editorial";
import { REPORT_COLUMNS } from "@/lib/editorial-report";
import { STATUS_AR, statusAr } from "@/lib/editorial-labels";
import { EVIL, call, count, db, signIn } from "./helpers";

// NOOR-ADM-07 (matrix A16, order 019 O19-11h): editorial counts as CSV, audited first, counts only.
const read = (f: string) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const exportCsv = (o = {}) => POST(call("POST", "/api/admin/editorial/export", {}, o));
/** Parse the export: drop the BOM, split CRLF rows, unquote the RFC 4180 cells. */
const parse = (text: string) => text.replace(/^\uFEFF/, "").trimEnd().split("\r\n").map((line) => [...line.matchAll(/"((?:[^"]|"")*)"/g)].map((m) => m[1].replace(/""/g, "\"")));
const seedContent = async (id: string, status: string) =>
  db().prepare("INSERT INTO content_items(id,world,slug,title,body,status) VALUES(?,?,?,?,?,?)").bind(id, "w", id, "عنوان " + id, "نص سري لا يخرج", status).run();

describe("POST /api/admin/editorial/export", () => {
  it("a reviewer gets a CSV with the same numbers as the dashboard, the right headers and no content text", async () => {
    await signIn("reviewer");
    await seedContent("c1", "NEEDS_SOURCE");
    await seedContent("c2", "NEEDS_SOURCE");
    await seedContent("c3", "IMPORTED");
    const res = await exportCsv();
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("text/csv; charset=utf-8");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(res.headers.get("Content-Disposition")).toMatch(/^attachment; filename="noor-editorial-\d{4}-\d{2}-\d{2}\.csv"$/);
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]); // UTF-8 BOM, so spreadsheets read Arabic right
    const text = new TextDecoder().decode(bytes);
    const rows = parse(text);
    expect(rows[0]).toEqual([...REPORT_COLUMNS]);
    expect(Number(res.headers.get("X-Export-Rows"))).toBe(rows.length - 1);
    const value = (section: string, metric: string, period = "all") => rows.find((r) => r[0] === section && r[1] === metric && r[2] === period)?.[3];
    const dash = await (await dashboardGet(call("GET", "/api/admin/editorial"))).json();
    expect(value("content", "imported")).toBe(String(dash.content.imported));
    expect(value("content", "imported")).toBe("3");
    expect(value("content", "status:NEEDS_SOURCE")).toBe("2");
    expect(value("content", "available_in_archive")).toBe(String(dash.content.available));
    expect(value("publication", "released")).toBe("0");
    for (const d of ["APPROVE", "REJECT", "REQUEST_CHANGES"]) for (const per of ["7d", "30d", "all"]) expect(value("reviews", d, per), d + per).toBe("0");
    expect(value("corrections", "oldest_age_days")).toBe(""); // not known yet: empty, never 0
    expect(text).not.toContain("نص سري");
    // Arabic column: the status is named in Arabic, the same words as the dashboard, never the raw code.
    const label = (section: string, metric: string, period = "all") => rows.find((r) => r[0] === section && r[1] === metric && r[2] === period)?.[4];
    expect(label("content", "status:NEEDS_SOURCE")).toBe("الحالة: " + STATUS_AR.NEEDS_SOURCE);
    expect(label("content", "status:IMPORTED")).toBe("الحالة: " + STATUS_AR.IMPORTED);
    for (const r of rows.slice(1)) expect(r[4], r.join()).not.toMatch(/[A-Z]{3,}/);
    // generated_at: an ISO time on the same UTC day as the file name.
    const at = value("report", "generated_at")!;
    expect(at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(res.headers.get("Content-Disposition")).toContain("noor-editorial-" + at.slice(0, 10) + ".csv");
    expect(text).not.toMatch(/@example\.test/);
  });
  it("writes one EDITORIAL_EXPORT audit row with the row count, and no file when the audit write fails", async () => {
    const u = await signIn("admin");
    const res = await exportCsv();
    const rows = parse(await res.text()).length - 1;
    const a = (await db().prepare("SELECT actor_id, target_id, detail_json FROM audit_events WHERE action=?").bind("EDITORIAL_EXPORT").all<{ actor_id: string; target_id: string; detail_json: string }>()).results;
    expect(a.length).toBe(1);
    expect(a[0]).toMatchObject({ actor_id: u.id, target_id: "editorial" });
    expect(JSON.parse(a[0].detail_json)).toEqual({ rows });
    await db().prepare("CREATE TRIGGER test_export_audit_down BEFORE INSERT ON audit_events WHEN NEW.action=\u0027EDITORIAL_EXPORT\u0027 BEGIN SELECT RAISE(ABORT, \u0027AUDIT_DOWN\u0027); END").run();
    const down = await exportCsv();
    expect(down.status).toBe(503);
    expect(down.headers.get("Content-Type")).not.toContain("text/csv");
    expect(await count("SELECT COUNT(*) AS n FROM audit_events WHERE action=?", "EDITORIAL_EXPORT")).toBe(1);
  });
  it("anonymous and learner get 403 REVIEWER_ACCESS_REQUIRED, cross-origin is refused, and nothing is exported", async () => {
    let res = await exportCsv();
    expect([res.status, (await res.json()).error]).toEqual([403, "REVIEWER_ACCESS_REQUIRED"]);
    await signIn("learner");
    res = await exportCsv();
    expect([res.status, (await res.json()).error]).toEqual([403, "REVIEWER_ACCESS_REQUIRED"]);
    await signIn("reviewer");
    res = await exportCsv(EVIL);
    expect([res.status, (await res.json()).error]).toEqual([403, "BAD_ORIGIN"]);
    expect(await count("SELECT COUNT(*) AS n FROM audit_events WHERE action=?", "EDITORIAL_EXPORT")).toBe(0);
  });
});

describe("dashboard and page wiring", () => {
  it("the dashboard API and the export read the same report function", () => {
    expect(read("app/api/admin/editorial/route.ts")).toContain("computeEditorialReport(db)");
    expect(read("app/api/admin/editorial/export/route.ts")).toContain("editorialReportRows(await computeEditorialReport(db), now)");
  });
  it("the dashboard and the export use one Arabic label table", () => {
    for (const f of ["components/admin-editorial.tsx", "lib/editorial-report.ts"]) {
      expect(read(f), f).toMatch(/from ["']@\/lib\/editorial-labels["']/);
      expect(read(f), f).not.toMatch(/NEEDS_SOURCE:\s*[\x27\x22]/);
    }
    expect(statusAr("ARCHIVED")).toBe("حالة أخرى: ARCHIVED");
  });
  it("the dashboard has an Arabic download button that posts to the export route", () => {
    const c = read("components/admin-editorial.tsx");
    expect(c).toContain("<ExportButton />");
    expect(c).toContain("fetch(\"/api/admin/editorial/export\", { method: \"POST\"");
    for (const v of Object.values(EXPORT_TEXT)) expect(v).toMatch(/[\u0600-\u06FF]/);
  });
});
