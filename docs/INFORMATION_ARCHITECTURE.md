# Information architecture (F09)

Source of truth: `docs/routes-inventory.csv` (52 pages, 39 API routes; the matrix's "110 routes" counted older plan rows). Pages are drawn by `components/experience.tsx`.
`tests/information-architecture.test.ts` fails when a page in the inventory is missing here, when a group row names a page that is not in the inventory, or when the aliases, header, phone menu, footer or admin nav below drift from the code.

This is the doc step. The build step (nav entry points) is a separate PR, after this doc is judged.

## Groups

Every page sits in exactly one group. An alias draws the same page as its main route.

| group | pages |
|---|---|
| Discover | `/`, `/explore`, `/worlds/[slug]`, `/worlds/[slug]/chapters/[n]`, `/search` |
| Quran | `/quran`, `/quran/[n]`, `/tafsir`, `/tafsir/[n]` |
| Learn | `/start`, `/tracks`, `/tracks/[slug]`, `/game`, `/challenges`, `/dashboard`, `/rewards` |
| Library and sources | `/library`, `/infographic/[id]`, `/verify/[id]`, `/archive/[id]`, `/corrections/[id]`, `/methodology`, `/sources` |
| Places and family | `/mosques`, `/mosques/[slug]`, `/kids`, `/family` |
| About and trust | `/pricing`, `/institutions`, `/support`, `/privacy`, `/terms`, `/accessibility` |
| Account | `/login`, `/register`, `/forgot`, `/reset`, `/verify-email`, `/mfa`, `/account` |
| Admin (staff only) | `/admin`, `/admin/editorial`, `/admin/content`, `/admin/questions`, `/admin/corrections`, `/admin/infographics`, `/admin/users`, `/admin/kpis`, `/admin/audit`, `/admin/ai`, `/admin/system`, `/admin/settings` |

## Aliases

| alias | draws the same page as |
|---|---|
| `/tafsir` | `/quran` |
| `/tracks` | `/start` |
| `/challenges` | `/game` |
| `/sources` | `/methodology` |
| `/family` | `/kids` |

## Navigation today

Header (`pages` in `components/experience.tsx`), in order:

| href | label |
|---|---|
| `/explore` | العوالم |
| `/quran` | القرآن |
| `/library` | الإنفوجرافيك |
| `/game` | رحلة المعرفة |
| `/mosques` | المساجد |
| `/search` | البحث |

The header button "ابدأ رحلتك" goes to `/start`. The account link goes to `/login` or `/account`. The phone menu shows the six header items plus `/dashboard` (لوحتي) and the account link.

Footer columns: Explore (`/explore`, `/quran`, `/library`, `/game`), Project (`/methodology`, `/institutions`, `/pricing`, `/admin`), Trust and help (`/support`, `/privacy`, `/terms`, `/accessibility`), Experiences (`/kids`, `/mosques`, `/dashboard`, `/rewards`).

Admin side nav (`lib/admin-shell.ts`, each item shown only with its permission): `/admin`, `/admin/editorial`, `/admin/content`, `/admin/questions`, `/admin/corrections`, `/admin/infographics`, `/admin/users`, `/admin/kpis`, `/admin/audit`, `/admin/ai`, `/admin/system`, `/admin/settings`.

## Entry points by reader

Each track page (`components/places-tracks.tsx`) links three worlds.

| reader | first page | then (links on that page) |
|---|---|---|
| beginner | home path card to `/tracks/beginner`; or "ابدأ رحلتك" (header and home hero) to `/start` | `/worlds/prophets`, `/worlds/sirah`, `/worlds/prophet-moments` |
| family | home path card to `/tracks/family`; or footer `/kids` | `/worlds/children`, `/worlds/prophet-day`, `/worlds/women` |
| researcher | home path card to `/tracks/researcher` | `/worlds/nawawi`, `/worlds/ghazawat`, `/worlds/scholars`; also header `/library` and `/search`, footer `/methodology` |

## Gaps found (for the build step)

1. `/tafsir/[n]` has no link from any page. Proposal: a link from each surah page (`/quran/[n]`) to its tafsir page.
2. `/search` is in the header and the phone menu, not the footer. Proposal: add it to the footer Explore column.
3. `/start` (the tracks list) is reached by the header button, which is hidden under 1150 px, and by the home hero button. Other pages and the phone menu have no link to it. Proposal: add it to the phone menu and the footer Explore column.
4. The footer links `/admin` (مساحة التحرير) for everyone, but only staff can use it. Proposal: keep it, and say it is for the editorial team.

Defaults taken (owner may change): the header keeps its six items; nothing is removed; aliases stay and are not linked.
