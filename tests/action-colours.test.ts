import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// NOOR-FE-02 slice 1 (matrix F02): one accent for actions from the brand tokens, every text pair AA in both themes.
const read = (f: string) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const css = read("app/styles/actions.css").replace(/\/\*[\s\S]*?\*\//g, "");
const globals = read("app/globals.css");

const pairs = (block: string) => Object.fromEntries([...block.matchAll(/--([\w-]+):\s*([^;}]+)/g)].map((m) => [m[1], m[2].trim()]));
const lightSite = pairs(/:root\{([^}]*)\}/.exec(globals)![1]);
const darkSite = pairs(/:root\[data-theme=dark\]\{([^}]*)\}/.exec(globals)![1]);
const aliases = pairs([...globals.matchAll(/:root\{([^}]*)\}/g)].map((m) => m[1]).join(";"));
const lightMine = pairs(/:root \{([^}]*)\}/.exec(css)![1]);
const darkMine = pairs(/:root\[data-theme=dark\] \{([^}]*)\}/.exec(css)![1]);

type Theme = "light" | "dark";
/** Resolve a custom property to a hex colour the way the browser does: this file, then the site tokens, for one theme. */
const hex = (theme: Theme, name: string): string => {
  const n = name.replace(/^--/, "");
  const v = (theme === "dark" ? darkMine[n] ?? lightMine[n] : lightMine[n]) ?? (theme === "dark" ? darkSite[n] : undefined) ?? lightSite[n] ?? aliases[n];
  if (!v) throw new Error(theme + ": no value for --" + n);
  const ref = /^var\(--([\w-]+)\)$/.exec(v);
  if (ref) return hex(theme, ref[1]);
  if (!/^#[0-9a-f]{3,6}$/i.test(v)) throw new Error(theme + ": not a colour --" + n + " = " + v);
  return v;
};
const lum = (h: string) => {
  const x = h.length === 4 ? h.slice(1).split("").map((c) => c + c).join("") : h.slice(1);
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const rule = (sel: string) => new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*\\{([^}]*)\\}").exec(css)?.[1] ?? "";
const prop = (block: string, p: string) => new RegExp("(?:^|;|\\s)" + p + ":\\s*var\\(--([\\w-]+)\\)").exec(block)?.[1];
/** The text and background a button shows, falling back to its base rule for what the hover rule does not set. */
const look = (theme: Theme, base: string, state?: string) => {
  const b = rule(base), s = state ? rule(state) : "";
  const text = prop(s, "color") ?? prop(b, "color");
  const bg = prop(s, "background") ?? prop(b, "background");
  return { text: hex(theme, text!), bg: hex(theme, bg!) };
};
const AA = 4.5;

describe("action colours", () => {
  it("is loaded after the site styles", () => {
    const l = read("app/layout.tsx");
    expect(l.indexOf("./styles/actions.css")).toBeGreaterThan(l.indexOf("./globals.css"));
  });
  it("uses only brand tokens: no colour typed in by hand, and every token it names exists in both themes", () => {
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgb|hsl/i);
    const named = [...new Set([...css.matchAll(/var\(--([\w-]+)\)/g)].map((m) => m[1]))];
    for (const theme of ["light", "dark"] as const) for (const n of named) expect(() => hex(theme, n), theme + " " + n).not.toThrow();
  });
  for (const theme of ["light", "dark"] as const) {
    describe(theme + " theme", () => {
      it("main buttons: readable at rest and on hover", () => {
        for (const [base, state] of [[".header-cta,\n.btn-primary"], [".header-cta,\n.btn-primary", ".header-cta:hover,\n.btn-primary:hover"]] as const) {
          const l = look(theme, base, state);
          expect(ratio(l.text, l.bg), JSON.stringify(l)).toBeGreaterThanOrEqual(AA);
        }
      });
      it("outline button on hover: green text on the pale fill is readable", () => {
        const bg = hex(theme, prop(rule(".btn-outline:hover"), "background")!);
        expect(ratio(hex(theme, "green"), bg)).toBeGreaterThanOrEqual(AA);
        expect(prop(rule(".btn-outline:hover"), "border-color")).toBe("usam-action");
      });
      it("light button: readable at rest and on hover", () => {
        for (const state of [undefined, ".btn-light:hover"]) {
          const l = look(theme, ".btn-light", state);
          expect(ratio(l.text, l.bg), JSON.stringify(l)).toBeGreaterThanOrEqual(AA);
        }
      });
    });
  }
  it("hover changes the colour, not only the lift", () => {
    for (const theme of ["light", "dark"] as const) {
      expect(look(theme, ".header-cta,\n.btn-primary", ".header-cta:hover,\n.btn-primary:hover").bg).not.toBe(look(theme, ".header-cta,\n.btn-primary").bg);
      expect(look(theme, ".btn-light", ".btn-light:hover").bg).not.toBe(look(theme, ".btn-light").bg);
    }
  });
  it("pressing a button settles the hover lift", () => {
    expect(css).toMatch(/:is\(\.header-cta, \.btn-primary, \.btn-outline, \.btn-light\):active \{\s*transform: none;/);
  });
});
