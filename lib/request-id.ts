/**
 * One request id per request (NOOR-U3-06, matrix U3-27).
 * worker/index.ts takes X-Request-Id from the proxy when it is a safe value, else makes a UUID, runs the whole request inside
 * runWithRequestId() and sets X-Request-Id on the response. Any code can then read currentRequestId(): the audit writer puts it in
 * the detail of every audit row (lib/audit.ts) and the error body helper adds it as request_id (lib/api-error.ts).
 * Same async-local pattern as lib/connector-context.ts, so concurrent requests never share an id.
 * Plain TypeScript so tests can import it.
 */
import { AsyncLocalStorage } from "node:async_hooks";

const store = new AsyncLocalStorage<string>();

/** A proxy value is trusted only when it is 1 to 64 characters of letters, digits and hyphens. Anything else is replaced. */
export const SAFE_REQUEST_ID = /^[A-Za-z0-9-]{1,64}$/;

/** The id for a request: the incoming X-Request-Id if safe, else a new UUID. */
export function requestIdFrom(incoming: string | null | undefined): string {
  return incoming && SAFE_REQUEST_ID.test(incoming) ? incoming : crypto.randomUUID();
}

export function runWithRequestId<T>(id: string, run: () => T): T {
  return store.run(id, run);
}

/** The id of the request being served, or undefined outside a request (for example in a unit test that calls a route directly). */
export function currentRequestId(): string | undefined {
  return store.getStore();
}

/**
 * Adds request_id to a JSON error body (status 400 and above, body is a JSON object with "error") that does not have one.
 * Any other response is returned as it is. This is the safety net behind lib/api-error.ts: it covers routes that build
 * their error by hand. Bodies over 64 KB are left alone.
 */
export async function withRequestIdInError(res: Response, id: string): Promise<Response> {
  if (res.status < 400 || !(res.headers.get("content-type") ?? "").includes("application/json")) return res;
  const declared = Number(res.headers.get("content-length") ?? 0);
  if (declared > 65536) return res;
  let body: unknown;
  try { body = await res.clone().json(); } catch { return res; }
  if (!body || typeof body !== "object" || Array.isArray(body) || !("error" in body) || "request_id" in body) return res;
  const headers = new Headers(res.headers);
  headers.delete("content-length");
  return new Response(JSON.stringify({ ...(body as Record<string, unknown>), request_id: id }), { status: res.status, statusText: res.statusText, headers });
}
