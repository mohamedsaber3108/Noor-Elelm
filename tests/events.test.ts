import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { POST as answer } from "@/app/api/quiz/answer/route";
import { POST as ucPost } from "@/app/api/user-content/route";
import { GET as eventsGet } from "@/app/api/admin/events/route";
import { PUT as adminPut } from "@/app/api/admin/settings/route";
import { EVENT_NAMES, MIN_GROUP, eventCounts, recordEvent } from "@/lib/events";
import { ERASE_TABLES, eraseUser } from "@/lib/erase-user";
import { EVENT_RETENTION_CHOICES, SETTING_KEYS, getSetting } from "@/lib/settings";
import { PRIVACY_SECTIONS_AR, PRIVACY_UPDATED_AR } from "@/lib/privacy-text";
import { trialQuestions } from "@/lib/quiz-bank";
import { call, count, db, seedUser, signIn } from "./helpers";

// S03 step 2 (docs/EVENTS_DESIGN.md): a server-side events table. Off by default, counts only, no personal data beyond the account id.
const read = (f: string) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const REASON = "Owner asked for this change in events.";
const turn = async (value: unknown, key = "events.enabled") => (await adminPut(call("PUT", "/api/admin/settings", { key, value, reason: REASON }))).status;
const total = () => count("SELECT COUNT(*) AS n FROM events");
const q = trialQuestions.find((x) => x.id === "t01")!;
const D = () => db() as unknown as D1Database;

async function answerOnce(userId: string) {
  const token = crypto.randomUUID();
  await db().prepare("INSERT INTO quiz_served(token,user_id,question_id,expires_at) VALUES(?,?,?,datetime('now','+15 minutes'))").bind(token, userId, q.id).run();
  return answer(call("POST", "/api/quiz/answer", { questionId: q.id, answerKey: q.correct, token }));
}

describe("events: the table and the settings", () => {
  it("the migration is additive: one new table, two indexes, no change to an old table", () => {
    const sql = read("drizzle/0015_events.sql");
    expect(sql.match(/CREATE TABLE/g)).toHaveLength(1);
    expect(sql).not.toMatch(/ALTER TABLE|INSERT |UPDATE |DELETE /i);
    expect(sql.match(/CREATE INDEX/g)).toHaveLength(2);
  });
  it("the table holds exactly the columns of the note and no personal column", async () => {
    const cols = (await db().prepare("SELECT name FROM pragma_table_info('events')").all<{ name: string }>()).results.map((c) => c.name);
    expect(cols).toEqual(["id", "name", "at", "version", "user_id", "ref", "ok", "consent"]);
  });
  it("events are off by default and retention is 90", async () => {
    expect(await getSetting(D(), "events.enabled")).toBe(false);
    expect(await getSetting(D(), "events.retention_days")).toBe("90");
    expect(SETTING_KEYS).toContain("events.enabled");
  });
  it("the settings page list of retention days equals the registry", () => {
    expect(read("components/admin-settings.tsx")).toContain("const RETENTION_UI = ['30', '60', '90'];");
    expect([...EVENT_RETENTION_CHOICES]).toEqual(["30", "60", "90"]);
  });
  it("an admin turns it on and sets retention, each change is audited; 45 days is refused", async () => {
    await signIn("admin");
    expect(await turn(true)).toBe(200);
    expect(await turn("45", "events.retention_days")).toBe(400);
    expect(await turn("30", "events.retention_days")).toBe(200);
    expect(await count("SELECT COUNT(*) AS n FROM audit_events WHERE action='SETTING_CHANGED' AND target_id LIKE 'events.%'")).toBe(2);
  });
  it("events are erased with the account", async () => {
    expect(ERASE_TABLES as readonly string[]).toContain("events");
    const u = await seedUser("learner");
    await db().prepare("INSERT INTO settings(key,value) VALUES('events.enabled','true')").run();
    await recordEvent(D(), "QUIZ_ANSWERED", u.id, "t01", true);
    expect(await total()).toBe(1);
    expect(await eraseUser(D(), u.id, { actorId: "system", actorRole: "system", source: "test" })).toBe(true);
    expect(await total()).toBe(0);
  });
});

describe("events: writing", () => {
  const on = () => db().prepare("INSERT INTO settings(key,value) VALUES('events.enabled','true')").run();
  it("writes nothing while off", async () => {
    const u = await signIn("learner");
    expect((await answerOnce(u.id)).status).toBe(200);
    expect(await total()).toBe(0);
  });
  it("a quiz answer writes one row: name, id, public question id, yes or no, privacy date", async () => {
    await on();
    const u = await signIn("learner");
    expect((await answerOnce(u.id)).status).toBe(200);
    const row = await db().prepare("SELECT * FROM events").first<Record<string, unknown>>();
    expect(row).toMatchObject({ name: "QUIZ_ANSWERED", user_id: u.id, ref: "t01", ok: 1, consent: PRIVACY_UPDATED_AR });
    expect(String(row!.version)).toBe("unknown");
    expect(Object.keys(row!)).toEqual(["id", "name", "at", "version", "user_id", "ref", "ok", "consent"]);
  });
  it("a repeated bookmark or lesson is one event, not two", async () => {
    await on();
    await signIn("learner");
    const id = (JSON.parse(read("data/archive-summaries.json")) as { id: string }[])[0].id;
    for (let i = 0; i < 2; i++) for (const action of ["bookmark", "read"]) expect((await ucPost(call("POST", "/api/user-content", { id, action }))).status).toBe(200);
    expect(await count("SELECT COUNT(*) AS n FROM events WHERE name='BOOKMARK_ADDED'")).toBe(1);
    expect(await count("SELECT COUNT(*) AS n FROM events WHERE name='LESSON_COMPLETED'")).toBe(1);
  });
  it("a visitor, an unknown name and a bad ref: nothing written, or no ref kept", async () => {
    await on();
    await recordEvent(D(), "QUIZ_ANSWERED", null, "t01");
    await recordEvent(D(), "NOT_A_NAME" as never, "u1");
    await recordEvent(D(), "BOOKMARK_ADDED", "u1", "https://example.test/a?b=c d");
    expect(await total()).toBe(1);
    expect((await db().prepare("SELECT ref FROM events").first<{ ref: string | null }>())!.ref).toBeNull();
  });
  it("a database failure never reaches the caller", async () => {
    await on();
    await db().prepare("ALTER TABLE events RENAME TO events_gone").run();
    await expect(recordEvent(D(), "QUIZ_ANSWERED", "u1", "t01")).resolves.toBeUndefined();
  });
  it("old rows are purged by the retention setting, at most once an hour", async () => {
    await on();
    const old = Date.now() - 100 * 86400000;
    await db().prepare("INSERT INTO events(id,name,at,version,user_id,consent) VALUES('o1','QUIZ_ANSWERED',?,'v','u1','c')").bind(old).run();
    await recordEvent(D(), "QUIZ_ANSWERED", "u1", "t01");
    expect(await count("SELECT COUNT(*) AS n FROM events WHERE id='o1'")).toBe(0);
    await db().prepare("INSERT INTO events(id,name,at,version,user_id,consent) VALUES('o2','QUIZ_ANSWERED',?,'v','u1','c')").bind(old).run();
    await recordEvent(D(), "QUIZ_ANSWERED", "u1", "t01");
    expect(await count("SELECT COUNT(*) AS n FROM events WHERE id='o2'")).toBe(1); // the hourly guard stopped a second purge
  });
});

describe("events: retention and failure", () => {
  const on = () => db().prepare("INSERT INTO settings(key,value) VALUES('events.enabled','true')").run();
  const age = (id: string, days: number) => db().prepare("INSERT INTO events(id,name,at,version,user_id,consent) VALUES(?,'QUIZ_ANSWERED',?,'v','u1','c')").bind(id, Date.now() - days * 86400000).run();
  it("retention 30 deletes a 40 day old row and keeps a 20 day old one", async () => {
    await on();
    await db().prepare("INSERT INTO settings(key,value) VALUES('events.retention_days','\"30\"')").run();
    await age("a40", 40); await age("a20", 20);
    await recordEvent(D(), "QUIZ_ANSWERED", "u1", "t01");
    expect(await count("SELECT COUNT(*) AS n FROM events WHERE id='a40'")).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM events WHERE id='a20'")).toBe(1);
  });
  it("a purge deletes in batches: 1200 old rows go in one run (3 rounds of 500)", async () => {
    await on();
    const old = Date.now() - 100 * 86400000;
    await Promise.all(Array.from({ length: 1200 }, (_, i) => db().prepare("INSERT INTO events(id,name,at,version,user_id,consent) VALUES(?,'QUIZ_ANSWERED',?,'v','u1','c')").bind("b" + i, old).run()));
    await recordEvent(D(), "QUIZ_ANSWERED", "u1", "t01");
    expect(await total()).toBe(1);
    expect(read("lib/events.ts")).toContain("LIMIT ?");
  });
  it("retention 90 keeps a 80 day old row", async () => {
    await on();
    await age("a80", 80);
    await recordEvent(D(), "QUIZ_ANSWERED", "u1", "t01");
    expect(await count("SELECT COUNT(*) AS n FROM events WHERE id='a80'")).toBe(1);
  });
  it("when the settings table cannot be read, nothing is written (fail closed)", async () => {
    await on();
    await db().prepare("ALTER TABLE settings RENAME COLUMN value TO value_x").run();
    await recordEvent(D(), "QUIZ_ANSWERED", "u1", "t01");
    expect(await total()).toBe(0);
  });
});

describe("events: reading", () => {
  const insert = (n: number, name = "QUIZ_ANSWERED") => Promise.all(Array.from({ length: n }, (_, i) =>
    db().prepare("INSERT INTO events(id,name,at,version,user_id,consent) VALUES(?,?,?,'abc','u'||?,'c')").bind(crypto.randomUUID(), name, Date.now() - 1000, i).run()));
  it("counts per name, day and release; a group under the minimum is hidden and counted", async () => {
    await insert(MIN_GROUP); await insert(MIN_GROUP - 1, "BOOKMARK_ADDED");
    const r = await eventCounts(D(), 30);
    expect(r.counts).toEqual([expect.objectContaining({ name: "QUIZ_ANSWERED", version: "abc", count: MIN_GROUP })]);
    expect(r.hiddenGroups).toBe(1);
  });
  it("the route is admin only, answers counts and never a user id", async () => {
    await insert(MIN_GROUP);
    await signIn("learner");
    expect((await eventsGet(call("GET", "/api/admin/events"))).status).toBe(403);
    await signIn("reviewer");
    expect((await eventsGet(call("GET", "/api/admin/events"))).status).toBe(403);
    await signIn("admin");
    const res = await eventsGet(call("GET", "/api/admin/events?days=7"));
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(JSON.parse(text).days).toBe(7);
    expect(text).not.toMatch(/user_id|"u\d"/);
  });
});

describe("events: the privacy text matches the code", () => {
  it("names each stored thing and the 90 day cap, and says visitors are not recorded", () => {
    const t = PRIVACY_SECTIONS_AR.find((s) => s.title === "أحداث الاستخدام")!.body;
    for (const w of ["اسم الحدث", "ووقته", "رقم نسخة الموقع", "معرّف حسابك", "عنوان IP", "لم يسجل الدخول", "٣٠ أو ٦٠ أو ٩٠ يومًا", "مع حسابك", "أُوقف التسجيل"]) expect(t, w).toContain(w);
    expect(EVENT_NAMES).toHaveLength(4);
  });
  it("the write path stores no request, IP or agent at all", () => {
    expect(read("lib/events.ts")).not.toMatch(/clientIp|user-agent|headers|Request/i);
  });
});
