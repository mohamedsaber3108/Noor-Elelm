/** Correction report triage (NOOR-ADM-09, O19-11i). Status lives in CORRECTION_TRIAGE audit rows; no row means OPEN. */
export const TRIAGE_STATUSES = ["OPEN", "RESOLVED", "DISMISSED"] as const;
export type TriageStatus = (typeof TRIAGE_STATUSES)[number];
export const TRIAGE_AR: Record<TriageStatus, string> = { OPEN: "مفتوح", RESOLVED: "صُحّح", DISMISSED: "لا يلزم تصحيح" };

/** The latest triage row per report, read in one query (rowid breaks ties inside one second). */
export async function triageByReport(db: D1Database): Promise<Map<string, { status: TriageStatus; note: string; at: string; by: string }>> {
  const rows = (await db.prepare(
    "SELECT t.target_id, t.detail_json, t.created_at, t.actor_id FROM audit_events t WHERE t.action='CORRECTION_TRIAGE' AND t.rowid=(SELECT MAX(x.rowid) FROM audit_events x WHERE x.action='CORRECTION_TRIAGE' AND x.target_id=t.target_id)",
  ).all<{ target_id: string; detail_json: string; created_at: string; actor_id: string }>()).results;
  const out = new Map<string, { status: TriageStatus; note: string; at: string; by: string }>();
  for (const r of rows) {
    let d: { status?: string; note?: string } = {};
    try { d = JSON.parse(r.detail_json); } catch { /* unreadable detail counts as open */ }
    const status = TRIAGE_STATUSES.includes(d.status as TriageStatus) ? (d.status as TriageStatus) : "OPEN";
    out.set(r.target_id, { status, note: d.note ?? "", at: r.created_at, by: r.actor_id });
  }
  return out;
}
