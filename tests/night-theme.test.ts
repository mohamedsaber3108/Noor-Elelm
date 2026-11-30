import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { THEME_BOOT, THEME_KEY } from "@/lib/theme";

// NOOR-FE-10 (matrix F13): night reading keeps the stored dark theme from the first paint, with no light flash.
const read = (f: string) => readFileSync(new URL("../" + f, import.meta.url), "utf8");

/** Runs the head script against a fake page and returns the html data-theme it leaves. */
function boot(stored: string | null | "throws", before?: string): string | undefined {
  const dataset: Record<string, string> = before ? { theme: before } : {};
  const localStorage = { getItem: (k: string) => { if (stored === "throws") throw new Error("blocked"); return k === THEME_KEY ? stored : null; } };
  runInNewContext(THEME_BOOT, { document: { documentElement: { dataset } }, localStorage });
  return dataset.theme;
}

describe("head script", () => {
  it("sets dark before the first paint when the reader chose dark", () => {
    expect(boot("dark")).toBe("dark");
  });
  it("keeps the light theme for everyone else: light, no choice, or any other value", () => {
    expect(boot("light")).toBe("light");
    expect(boot(null)).toBe("light");
    expect(boot("blue")).toBe("light");
  });
  it("never breaks the page when storage is blocked (private mode): it leaves the page as it is", () => {
    expect(() => boot("throws")).not.toThrow();
    expect(boot("throws")).toBeUndefined();
  });
  it("reads the same key the header switch writes", () => {
    const exp = read("components/experience.tsx");
    expect(THEME_KEY).toBe("nai-theme");
    expect(exp).toContain("localStorage.getItem(\u0027nai-theme\u0027)");
    expect(exp).toContain("localStorage.setItem(\u0027nai-theme\u0027,dark?\u0027dark\u0027:\u0027light\u0027)");
  });
});

describe("wiring", () => {
  it("the layout runs the script inside <head>, before <body>, and allows the attribute it adds before hydration", () => {
    const l = read("app/layout.tsx");
    expect(l).toContain("import { THEME_BOOT } from \"@/lib/theme\";");
    expect(l).toContain("<html lang=\"ar\" dir=\"rtl\" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{__html:THEME_BOOT}}/></head><body>");
  });
  it("the header switch effect skips its first run, so it never writes light over a stored dark choice", () => {
    const exp = read("components/experience.tsx");
    const i = exp.indexOf("const themeRead=useRef(false);");
    expect(i).toBeGreaterThan(-1);
    const effect = exp.slice(exp.indexOf("useEffect(()=>{/* NOOR-FE-10", i));
    expect(effect.indexOf("if(!themeRead.current){themeRead.current=true;return}")).toBeGreaterThan(-1);
    expect(effect.indexOf("if(!themeRead.current)")).toBeLessThan(effect.indexOf("document.documentElement.dataset.theme="));
  });
  it("the script is small and only touches the theme", () => {
    expect(THEME_BOOT.length).toBeLessThan(200);
    expect(THEME_BOOT).not.toMatch(/fetch|cookie|eval|innerHTML|location/);
  });
});
