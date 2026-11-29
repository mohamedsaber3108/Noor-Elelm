import { NextResponse } from "next/server";
import { currentRequestId } from "@/lib/request-id";

/**
 * The one JSON error answer for API routes (NOOR-U3-06): { error, request_id, ...extra }. request_id is the id of this request
 * (also in the X-Request-Id header and in the audit rows of the request).
 * Outside a request (a unit test that calls a route directly, not through the worker) there is no id, so the field is left out:
 * a made-up id could not be found in any log. In production every request has one (worker/index.ts).
 * The admin routes use it. Routes that build errors by hand still get request_id from the worker (withRequestIdInError).
 */
export function apiError(error: string, status: number, extra: Record<string, unknown> = {}, headers: Record<string, string> = {}) {
  const request_id = currentRequestId();
  return NextResponse.json({ error, ...extra, ...(request_id ? { request_id } : {}) }, { status, headers });
}
