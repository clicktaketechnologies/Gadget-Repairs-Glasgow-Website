// Centralized backend API base URL resolver (single source of truth).
//
// Resolution priority:
//   1. NEXT_PUBLIC_API_URL   — explicit override (canonical name; set by the
//                              Firebase CI build, GitHub Actions, or any host)
//   2. NEXT_PUBLIC_API_BASE  — legacy name, kept for backward compatibility
//                              with older CI configs / previously built bundles
//   3. RENDER_EXTERNAL_URL   — Render injects this automatically at runtime on
//                              the backend, so a deployment there auto-detects
//                              its own external URL without configuration
//   4. Production fallback   — DEFAULT_RENDER_BACKEND (the Render service URL)
//                              when building for production with none of the
//                              above set (e.g. a manual static-export build)
//   5. Development fallback  — empty string → fetches stay relative
//                              ("/api/...") so `next dev` talks to its own
//                              API routes on the same origin.
//
// - Local dev + Render runtime (API served from the same origin): relative
//   fetches → same-origin requests, no CORS involved.
// - Firebase Hosting (static export): Firebase cannot proxy /api/** to an
//   external backend, so the CI build sets NEXT_PUBLIC_API_URL to the Render
//   backend URL and all API calls go cross-origin (CORS allowlist in
//   src/lib/cors.ts covers the Firebase origins).

const DEFAULT_RENDER_BACKEND = "https://gadgetrepairsglasgow.onrender.com";

const IS_PRODUCTION = process.env.NODE_ENV === "production";

export const API_BASE: string =
  process.env.NEXT_PUBLIC_API_URL ||
  process.env.NEXT_PUBLIC_API_BASE ||
  process.env.RENDER_EXTERNAL_URL ||
  (IS_PRODUCTION ? DEFAULT_RENDER_BACKEND : "");

/**
 * Absolute origin of the backend, always usable server-side (emails, SEO,
 * metadata, webhooks) even when API_BASE is empty in local dev.
 */
export const BACKEND_URL: string = API_BASE || DEFAULT_RENDER_BACKEND;

export function apiUrl(path: string): string {
  if (!path.startsWith("/")) return `${API_BASE}/${path}`;
  return `${API_BASE}${path}`;
}
