# Adoption checklist (S05)

Use this list before adding a dependency, a font, a design kit, a hosted service or a model. One PR adds one thing, and its body answers every line.

## Before adding

1. **Need.** Which matrix row needs it, and why the code already in the repo cannot do it.
2. **Licence.** The SPDX id from the package's own `package.json` or LICENSE file. MIT, ISC, Apache-2.0, BSD and OFL-1.1 (fonts) are fine. Anything else (GPL, AGPL, custom, "free for non-commercial use", no licence) goes to the owner first.
3. **Cost.** Free, or the monthly price and who pays. Any paid service, paid asset or paid API key goes to the owner first; noor spends nothing without approval.
4. **Release age.** `pnpm-workspace.yaml` sets `minimumReleaseAge: 10080` (7 days). Do not lower it. A version newer than 7 days waits.
5. **Pin.** Exact version for anything that runs in production or in the build. Check the lockfile entry: an `integrity` hash, and no install scripts unless reviewed.
6. **Size and runtime.** What it adds to the client bundle, and whether it runs in the Cloudflare Workers runtime. No runtime version bumps in the same PR.
7. **Privacy.** What data it sends and to whom. Anything that leaves the server or the browser is named in the privacy text (`lib/privacy-text.ts`).
8. **Flag.** A new feature ships behind a setting or a flag that is off in production until the owner turns it on.

## Rollback

- Every adoption is one PR, so the rollback is a revert of that PR plus `pnpm install`.
- A migration that comes with it must be additive (new table or new nullable column), so the old code still runs on the new schema.
- Say in the PR body how to turn it off without a deploy (the flag or setting), when there is one.

## Runtime dependencies today

Licences read from each package's installed `package.json`. `tests/design-docs.test.ts` fails when a runtime dependency is missing from this table, or when this table names a package that is not a runtime dependency.

| package | range | licence |
|---|---|---|
| `@base-ui/react` | `^1.7.0` | MIT |
| `@fontsource/amiri` | `^5.3.0` | OFL-1.1 |
| `@fontsource/ibm-plex-sans-arabic` | `^5.3.0` | OFL-1.1 |
| `@fontsource/inter` | `^5.3.0` | OFL-1.1 |
| `@hookform/resolvers` | `^5.7.1` | MIT |
| `@shadcn/react` | `^0.3.0` | MIT |
| `class-variance-authority` | `0.7.1` | Apache-2.0 |
| `clsx` | `2.1.1` | MIT |
| `cmdk` | `^1.1.1` | MIT |
| `date-fns` | `^4.4.0` | MIT |
| `drizzle-orm` | `0.45.2` | Apache-2.0 |
| `embla-carousel-react` | `^8.6.0` | MIT |
| `input-otp` | `^1.4.2` | MIT |
| `lucide-react` | `^1.31.0` | ISC |
| `next` | `16.4.6` | MIT |
| `next-themes` | `^0.4.6` | MIT |
| `qrcode.react` | `^4.2.0` | ISC |
| `radix-ui` | `^1.6.7` | MIT |
| `react` | `19.3.1` | MIT |
| `react-day-picker` | `^10.0.1` | MIT |
| `react-dom` | `19.3.1` | MIT |
| `react-hook-form` | `^7.85.0` | MIT |
| `react-resizable-panels` | `^4.12.2` | MIT |
| `recharts` | `^3.8.0` | MIT |
| `sonner` | `^2.0.8` | MIT |
| `tailwind-merge` | `3.6.0` | MIT |
| `vaul` | `^1.1.2` | MIT |
| `zod` | `^3.25.76` | MIT |
