import { NextResponse } from "next/server";
import { env } from "cloudflare:workers";
import { getPublicSettings } from "@/lib/settings";
import { reciteAlongEnabled } from "@/lib/recite-along/config";

/** Public: only site.* and feature.* keys, plus env feature flags. No auth. Short cache. Defaults are returned when the database is unavailable. */
export async function GET() {
  return NextResponse.json({ settings: await getPublicSettings(env.DB), features: { reciteAlong: reciteAlongEnabled(env) } }, { headers: { "Cache-Control": "public, max-age=30" } });
}
