// Small helpers for API route responses.
//
// Every bookings read/write route must set `Cache-Control: no-store` so no
// intermediary (browser, CDN, service worker) ever serves a stale booking
// list — this was one of the root causes of "trash reappears after refresh".
import { NextResponse } from "next/server";
import { setCorsHeaders } from "@/lib/cors";

export function noStore(res: NextResponse): NextResponse {
  res.headers.set("Cache-Control", "no-store, no-cache, must-revalidate");
  res.headers.set("Pragma", "no-cache");
  res.headers.set("Expires", "0");
  return res;
}

/** JSON response with CORS + no-store in one call. */
export function jsonNoStore(
  body: unknown,
  init?: ResponseInit,
  origin?: string
): NextResponse {
  return noStore(setCorsHeaders(NextResponse.json(body, init), origin));
}

export function serverError(origin?: string, detail?: string): NextResponse {
  return jsonNoStore(
    {
      error:
        detail ||
        "Bookings storage is unavailable. Check TURSO_DATABASE_URL / TURSO_AUTH_TOKEN on the server and try again.",
    },
    { status: 500 },
    origin
  );
}
