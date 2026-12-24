// CORS preflight middleware for the API.
//
// Per-route setCorsHeaders (src/lib/cors.ts) already decorates actual
// GET/POST responses. Next.js auto-answers OPTIONS requests with a bare 204
// (no CORS headers), which makes browsers fail the preflight for every
// cross-origin POST/JSON request — e.g. the Firebase static site calling the
// Render backend directly. This middleware answers /api OPTIONS requests with
// the full CORS preflight headers instead.
import { NextRequest, NextResponse } from "next/server";

const ALLOWED_ORIGINS = [
  "https://www.gadgetrepairsglasgow.co.uk",
  "https://gadgetrepairsglasgow.co.uk",
  "https://gadget-repairs-glasgow.web.app",
  "https://gadget-repairs-glasgow.firebaseapp.com",
  // Render backend itself (serves the site + API on the same origin)
  "https://gadgetrepairsglasgow.onrender.com",
  // Additional allowed storefront origins
  "https://www.gadgetdoctorls.co.uk",
  "https://gadgetdoctorls.co.uk",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
];

function corsHeaders(origin?: string | null): Record<string, string> {
  const allowOrigin =
    origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers":
      "Content-Type, Authorization, X-Admin-Token",
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

export function middleware(req: NextRequest) {
  if (
    req.method === "OPTIONS" &&
    req.nextUrl.pathname.startsWith("/api")
  ) {
    return new NextResponse(null, {
      status: 204,
      headers: corsHeaders(req.headers.get("origin")),
    });
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/api/:path*"],
};
