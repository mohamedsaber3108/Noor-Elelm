/**
 * One place for the cache and indexing headers of private responses (NOOR-U3-03, matrix U3-35 and U3-39).
 * worker/index.ts calls sensitiveHeaders() for every production response, so a route that forgets a header, or sets a weaker
 * one such as plain "no-store", still leaves the worker as "private, no-store". Plain TypeScript so tests can import it.
 *
 * Private means: a signed-in user's data or an admin function. Public data (/api/settings, /api/health, /api/archive and the
 * public pages) keeps the cache headers its route sets.
 * shortcut: the admin path prefix is fixed ("/admin"). U3-39 asks for a prefix read from an env variable; the page routes
 * (lib/routes.ts and the chain in components/experience.tsx) are fixed text, so that needs a route change of its own.
 */

/** API prefixes whose responses depend on the signed-in user, or are admin functions. /api/auth holds the session and every sign-in step. */
export const PRIVATE_API_PREFIXES = [
  "/api/admin", "/api/me", "/api/account", "/api/auth", "/api/user-content", "/api/quiz", "/api/corrections",
] as const;

/** Page prefixes that must not be indexed: the admin area and the pages that only make sense for one signed-in person or one link. */
export const NOINDEX_PAGE_PREFIXES = [
  "/admin", "/account", "/mfa", "/dashboard", "/login", "/register", "/forgot", "/reset", "/verify-email",
] as const;

const under = (path: string, prefix: string) => path === prefix || path.startsWith(prefix + "/");

export const isPrivateApi = (path: string) => PRIVATE_API_PREFIXES.some((p) => under(path, p));
export const isAdminPage = (path: string) => under(path, "/admin");
/** Every API path and every private page is kept out of search results. */
export const isNoindex = (path: string) => under(path, "/api") || NOINDEX_PAGE_PREFIXES.some((p) => under(path, p));

/** Sets Cache-Control and X-Robots-Tag on `headers` for this path. Other paths are left alone. */
export function sensitiveHeaders(headers: Headers, pathname: string): void {
  if (isPrivateApi(pathname) || isAdminPage(pathname)) headers.set("Cache-Control", "private, no-store");
  if (isNoindex(pathname)) headers.set("X-Robots-Tag", "noindex, nofollow");
}
