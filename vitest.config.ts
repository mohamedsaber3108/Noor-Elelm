import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const p = (rel: string) => fileURLToPath(new URL(rel, import.meta.url));

// Tests run in plain Node or in happy-dom (*.dom.test.ts): no browser, no server, no network.
// `cloudflare:workers` and `next/headers` are replaced by small stand-ins in tests/.
export default defineConfig({
  resolve: {
    alias: [
      { find: /^cloudflare:workers$/, replacement: p("./tests/mocks/cloudflare-workers.ts") },
      { find: /^next\/headers$/, replacement: p("./tests/mocks/next-headers.ts") },
      { find: /^@\//, replacement: p("./") },
    ],
  },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: "node",
          environment: "node",
          include: ["tests/**/*.test.ts"],
          exclude: ["e2e/**", "node_modules/**", "dist/**", "tests/**/*.dom.test.ts"],
          setupFiles: ["tests/setup.ts"],
        },
      },
      // O19-13b: React components rendered into happy-dom (tests/dom.ts). No database stub here.
      {
        extends: true,
        test: { name: "dom", environment: "happy-dom", include: ["tests/**/*.dom.test.ts"] },
      },
    ],
  },
});
