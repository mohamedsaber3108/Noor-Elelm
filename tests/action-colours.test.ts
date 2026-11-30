import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// NOOR-FE-02 slice 1 (matrix F02): one accent for actions from the brand tokens, every text pair AA.
const read = (f: string) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const css = read("app/styles/actions.css").replace(/\/\*[\s\S]*?\*\//g, "");
const globals = read("app/globals.css");

// Brand tokens from the first :root block in globals.css.
const root = /:root\{([^}]*)\}/.exec(globals)![1];
const tokens: Record<string, string> = Object.fromEntries([...root.matchAll(/--([\w-]+):(#[0-9a-f]{3,6})/gi)].map((m) => [m[1], m[2]]));
const mine: Record<string, string> = Object.fromEntries([...css.matchAll(/--(usam-action[\w-]*):\s*var\(--([\w-]+)\)/g)].map((m) => [m[1], m[2]]));
const hex = (name: string): string => {
  const n = name.replace(/^--/, "");
  if (mine[n]) return hex(mine[n]);
  if (n === "wash") return tokens["surface-2"];
  const v = tokens[n];
  if (!v) throw new Error("no token " + n);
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

describe("action colours", () => {
  it("is loaded after the site styles", () => {
    const l = read("app/layout.tsx");
    expect(l.indexOf("./styles/actions.css")).toBeGreaterThan(l.indexOf("./globals.css"));
  });
  it("uses only brand tokens: no colour typed in by hand", () => {
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgb|hsl/i);
    for (const t of Object.values(mine)) expect(["green", "deep", "surface", "wash"]).toContain(t);
  });
  it("main buttons: brand green, deep green on hover, white text, both AA", () => {
    const base = rule(".header-cta,\n.btn-primary"), hover = rule(".header-cta:hover,\n.btn-primary:hover");
    const text = hex(prop(base, "color")!);
    expect(ratio(text, hex(prop(base, "background")!))).toBeGreaterThanOrEqual(4.5);
    expect(ratio(text, hex(prop(hover, "background")!))).toBeGreaterThanOrEqual(4.5);
    expect(prop(hover, "background")).toBe("usam-action-strong");
  });
  it("outline button on hover: green edge, pale green fill, green text still AA", () => {
    const hover = rule(".btn-outline:hover");
    expect(prop(hover, "border-color")).toBe("usam-action");
    expect(ratio(tokens.green, hex(prop(hover, "background")!))).toBeGreaterThanOrEqual(4.5);
  });
  it("light button: deep green text on white, cream on hover, both AA", () => {
    const base = rule(".btn-light"), hover = rule(".btn-light:hover");
    const text = hex(prop(base, "color")!);
    expect(ratio(text, hex(prop(base, "background")!))).toBeGreaterThanOrEqual(4.5);
    expect(ratio(text, tokens.cream)).toBeGreaterThanOrEqual(4.5);
    expect(hover).toContain("background: var(--cream)");
  });
  it("pressing a button settles the hover lift", () => {
    expect(css).toMatch(/:is\(\.header-cta, \.btn-primary, \.btn-outline, \.btn-light\):active \{\s*transform: none;/);
  });
});
