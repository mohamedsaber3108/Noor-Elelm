/**
 * Learner KPIs for admins (NOOR-ADM-02, matrix row A11).
 * Counts come from existing tables only: users, quiz_attempts, point_ledger, progress.
 * Each KPI carries its definition, period, source tables and update time.
 * A KPI that the tables cannot answer is returned as unavailable with an Arabic reason, never as 0.
 * Arabic only. Plain TypeScript so tests can import it.
 */
export const PERIODS = [7, 30] as const;
export type PeriodDays = (typeof PERIODS)[number];

export type PeriodValue = { days: PeriodDays; label: string; value: number | null; note?: string };

export type Kpi =
  | { id: string; label: string; definition: string; source: string; unit: "count" | "percent" | "coins"; updatedAt: string; available: true; periods: PeriodValue[] }
  | { id: string; label: string; definition: string; source: string; unit: "count" | "percent" | "coins"; updatedAt: string; available: false; reason: string };

export type KpiReport = { updatedAt: string; kpis: Kpi[] };

export const PERIOD_LABEL: Record<PeriodDays, string> = { 7: "آخر ٧ أيام", 30: "آخر ٣٠ يومًا" };

export const DEFINITIONS = {
  activeLearners: "عدد المتعلمين المختلفين (حساب بدور متعلم) الذين أجابوا عن سؤال أو أكملوا درسًا خلال الفترة. لا تُحسب حسابات الموقوفين.",
  quizAccuracy: "عدد الإجابات الصحيحة مقسومًا على عدد كل المحاولات في الفترة، بالنسبة المئوية. تُحسب محاولات المتعلمين فقط، ولا تُحسب حسابات الموقوفين.",
  coins: "مجموع العملات التي مُنحت للمتعلمين في دفتر النقاط خلال الفترة. تُحسب المنح فقط (القيم الموجبة)، ولا تُحسب حسابات الموقوفين.",
  completion: "عدد الدروس التي أكملها المتعلمون خلال الفترة. كل درس يُعدّ مرة واحدة لكل متعلم. لا تُحسب حسابات الموقوفين.",
  dropOff: "نسبة من بدأ درسًا ولم يكمله.",
} as const;

export const DROP_OFF_REASON =
  "لا يمكن حسابه الآن: جدول التقدم يحفظ الدروس المكتملة فقط، ولا يحفظ بداية الدرس. بلا بداية لا نعرف من توقف.";

const LABELS = {
  activeLearners: "المتعلمون النشطون",
  quizAccuracy: "دقة الاختبارات",
  coins: "العملات الممنوحة",
  completion: "الدروس المكتملة",
  dropOff: "التوقف قبل الإكمال",
} as const;

type Db = { prepare(sql: string): { bind(...a: unknown[]): { first<T>(): Promise<T | null> } } };

/** Every KPI counts learners only: staff rows and suspended accounts (users.suspended_at set) are left out. Alias: u. */
const LEARNER = "u.role='learner' AND u.suspended_at IS NULL";
const num = (v: unknown) => Number(v ?? 0);
const since = (d: PeriodDays) => `datetime('now','-${d} days')`;

async function one<T>(db: Db, sql: string): Promise<T | null> {
  return db.prepare(sql).bind().first<T>();
}

/** Computes every KPI. Throws when the database cannot answer, so callers show an error and never zeros. */
export async function computeLearnerKpis(db: Db, now: Date = new Date()): Promise<KpiReport> {
  const updatedAt = now.toISOString();
  const active: PeriodValue[] = [], accuracy: PeriodValue[] = [], coins: PeriodValue[] = [], done: PeriodValue[] = [];

  for (const d of PERIODS) {
    const s = since(d);
    const a = await one<{ n: number }>(db,
      `SELECT COUNT(*) AS n FROM users u WHERE ${LEARNER} AND (` +
        `EXISTS (SELECT 1 FROM quiz_attempts q WHERE q.user_id=u.id AND q.created_at>=${s}) OR ` +
        `EXISTS (SELECT 1 FROM progress p WHERE p.user_id=u.id AND p.completed_at>=${s}))`);
    active.push({ days: d, label: PERIOD_LABEL[d], value: num(a?.n) });

    const q = await one<{ total: number; right: number | null }>(db,
      `SELECT COUNT(*) AS total, SUM(CASE WHEN q.correct=1 THEN 1 ELSE 0 END) AS right FROM quiz_attempts q JOIN users u ON u.id=q.user_id WHERE ${LEARNER} AND q.created_at>=${s}`);
    const total = num(q?.total);
    accuracy.push(total === 0
      ? { days: d, label: PERIOD_LABEL[d], value: null, note: "لا توجد محاولات في هذه الفترة، فلا نسبة لها." }
      : { days: d, label: PERIOD_LABEL[d], value: Math.round((num(q?.right) / total) * 1000) / 10 });

    const c = await one<{ n: number | null }>(db, `SELECT SUM(l.delta) AS n FROM point_ledger l JOIN users u ON u.id=l.user_id WHERE ${LEARNER} AND l.delta>0 AND l.created_at>=${s}`);
    coins.push({ days: d, label: PERIOD_LABEL[d], value: num(c?.n) });

    const p = await one<{ n: number }>(db, `SELECT COUNT(*) AS n FROM progress p JOIN users u ON u.id=p.user_id WHERE ${LEARNER} AND p.completed_at>=${s}`);
    done.push({ days: d, label: PERIOD_LABEL[d], value: num(p?.n) });
  }

  const base = { updatedAt, available: true as const };
  return {
    updatedAt,
    kpis: [
      { id: "activeLearners", label: LABELS.activeLearners, definition: DEFINITIONS.activeLearners, source: "سجل المستخدمين، سجل محاولات الاختبار، سجل تقدم الدروس", unit: "count", periods: active, ...base },
      { id: "quizAccuracy", label: LABELS.quizAccuracy, definition: DEFINITIONS.quizAccuracy, source: "سجل المستخدمين، سجل محاولات الاختبار", unit: "percent", periods: accuracy, ...base },
      { id: "coins", label: LABELS.coins, definition: DEFINITIONS.coins, source: "سجل المستخدمين، دفتر النقاط", unit: "coins", periods: coins, ...base },
      { id: "completion", label: LABELS.completion, definition: DEFINITIONS.completion, source: "سجل المستخدمين، سجل تقدم الدروس", unit: "count", periods: done, ...base },
      { id: "dropOff", label: LABELS.dropOff, definition: DEFINITIONS.dropOff, source: "سجل تقدم الدروس", unit: "percent", updatedAt, available: false, reason: DROP_OFF_REASON },
    ],
  };
}
