import handler from "vinext/server/fetch-handler";
import { runWithConnectorBinding } from "../lib/connector-context";
import { sensitiveHeaders } from "../lib/response-headers";
import type { ConnectorBinding } from "../lib/connector-contract.mjs";
import { requestIdFrom, runWithRequestId, withRequestIdInError } from "../lib/request-id";
import { reciteAlongEnabled } from "../lib/recite-along/config";
import { PERMISSIONS_OFF, PERMISSIONS_RECITE, reciteAlongCsp } from "../lib/recite-along/headers";

const MAX_BODY_BYTES = 1024 * 1024;
// shortcut: script-src has 'unsafe-inline' because the server renderer writes inline bootstrap and RSC data
// scripts on every page without a per-request nonce; move to nonces when vinext can pass one.
// When script-src moves to nonces, also add THEME_BOOT_SHA256 from lib/theme.ts (the night-theme head script),
// or that script is blocked and the white flash returns. Do not add the hash before then: any hash or nonce makes
// browsers ignore unsafe-inline, which would block the renderer scripts today.
// Fonts are self-hosted (app/globals.css imports @fontsource), so style-src and font-src are self only.
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "frame-ancestors 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");
// RECITE_ALONG_ENABLED on (matrix F18 C1): wasm, worker and tilawa.dev downloads allowed, microphone for this origin only.
const CSP_RECITE = reciteAlongCsp(CSP);
const worker = {
  fetch(request: Request, env: Cloudflare.Env, ctx: ExecutionContext<{ CONNECTORS?: ConnectorBinding }>) {
    let binding = ctx.props?.CONNECTORS;
    // Local preview emulates the same request-scoped capability. This branch and
    // the auxiliary service binding are absent from production builds.
    if (import.meta.env.DEV && !binding && env.CONNECTORS) {
      const preview = env.CONNECTORS;
      const expiresAt = Date.now() + 60_000;
      binding = {
        async getContext() {
          if (Date.now() >= expiresAt) return { status: "request_context_expired" };
          return preview.getContext?.() ?? { status: "binding_unavailable" };
        },
        async invoke(connectorId, actionName, args) {
          if (Date.now() >= expiresAt) {
            return { status: "request_context_expired", message: "This request has expired. Please try again." };
          }
          return preview.invoke(connectorId, actionName, args);
        },
      };
    }
    // One id per request: the proxy's X-Request-Id when it is a safe value, else a new UUID (lib/request-id.ts).
    const requestId = requestIdFrom(request.headers.get("x-request-id"));
    return runWithRequestId(requestId, () => runWithConnectorBinding(binding, async () => {
      // Buffer request bodies up front: caps payload size, and guarantees the stream is fully
      // consumed even when a route rejects early (keeps local Miniflare keep-alive connections healthy).
      let req = request;
      if (request.body) {
        const declared = Number(request.headers.get("content-length") || 0);
        if (declared > MAX_BODY_BYTES) return new Response(JSON.stringify({ error: "PAYLOAD_TOO_LARGE", request_id: requestId }), { status: 413, headers: { "Content-Type": "application/json", "X-Request-Id": requestId } });
        const buf = await request.arrayBuffer();
        if (buf.byteLength > MAX_BODY_BYTES) return new Response(JSON.stringify({ error: "PAYLOAD_TOO_LARGE", request_id: requestId }), { status: 413, headers: { "Content-Type": "application/json", "X-Request-Id": requestId } });
        req = new Request(request, { body: buf });
      }
      // Error bodies get request_id, every response gets X-Request-Id (also in development).
      const res = await withRequestIdInError(await handler.fetch(req, env, ctx), requestId);
      if (import.meta.env.DEV) {
        const dev = new Response(res.body, res);
        dev.headers.set("X-Request-Id", requestId);
        return dev;
      }
      const out = new Response(res.body, res);
      out.headers.set("X-Request-Id", requestId);
      out.headers.set("X-Content-Type-Options", "nosniff");
      out.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
      out.headers.set("X-Frame-Options", "SAMEORIGIN");
      const recite = reciteAlongEnabled(env);
      out.headers.set("Permissions-Policy", recite ? PERMISSIONS_RECITE : PERMISSIONS_OFF);
      out.headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
      // Report-only unless CSP_MODE=enforce. No report endpoint exists: violations show in the browser console only.
      const enforce = String((env as unknown as Record<string, unknown>).CSP_MODE || "").toLowerCase() === "enforce";
      out.headers.set(enforce ? "Content-Security-Policy" : "Content-Security-Policy-Report-Only", recite ? CSP_RECITE : CSP);
      // Private responses are never cached by a shared cache; admin and account pages carry noindex (lib/response-headers.ts).
      sensitiveHeaders(out.headers, new URL(request.url).pathname);
      return out;
    }));
  },
};

export default worker;
