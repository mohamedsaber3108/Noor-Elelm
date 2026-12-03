import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// NOOR-SHR-02: no window.confirm is left in the app, and the dialog styles use theme variables only.
const read = (f: string) => readFileSync(new URL("../" + f, import.meta.url), "utf8");

describe("confirm dialog wiring", () => {
  it("the admin pages ask through useConfirm, not window.confirm", () => {
    for (const f of ["components/admin-questions.tsx", "components/admin-users.tsx"]) {
      const s = read(f);
      expect(s, f).not.toContain("window.confirm(");
      expect(s, f).toContain("const [askConfirm, confirmDialog] = useConfirm();");
      expect(s, f).toContain("<AdminShell>{confirmDialog}");
    }
    expect(read("components/admin-users.tsx").match(/await askConfirm\(/g)).toHaveLength(2);
    expect(read("components/admin-questions.tsx").match(/await askConfirm\(/g)).toHaveLength(1);
  });
  it("the retire and reset-MFA prompts name the question and the person", () => {
    const qs = read("components/admin-questions.tsx");
    expect(qs).toContain("'إيقاف السؤال «' + (Array.from(q.question).length > 80 ? Array.from(q.question).slice(0, 80).join('') + '…' : q.question) + '»؟'");
    expect(qs).toContain(": 'إيقاف هذا السؤال؟')"); // an empty question keeps the plain wording
    expect(read("components/admin-users.tsx")).toContain("message: 'إعادة ضبط التحقق بخطوتين لـ ' + u.name + '؟");
  });
  it("loads dialog.css, which uses theme colours and logical sides only, and no motion", () => {
    expect(read("app/layout.tsx")).toContain('import "./styles/dialog.css";');
    const css = read("app/styles/dialog.css").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|\brgba?\(/i);
    expect(css).not.toMatch(/\b(margin|padding)-(left|right)\b|\b(left|right):/);
    expect(css).not.toMatch(/transition|animation/);
  });
});
