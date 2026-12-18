// API base URL resolution for the frontend.
//
// - Local dev + Render runtime (API served from the same origin): empty string
//   → fetches stay relative ("/api/...") → same-origin requests.
// - Firebase Hosting (static export): Firebase cannot proxy /api/** to an
//   external backend, so the build sets NEXT_PUBLIC_API_BASE to the Render
//   backend URL and all API calls go cross-origin (CORS allowlist in
//   src/lib/cors.ts covers the Firebase origins).
export const API_BASE = process.env.NEXT_PUBLIC_API_BASE || "";

export function apiUrl(path: string): string {
  if (!path.startsWith("/")) return `${API_BASE}/${path}`;
  return `${API_BASE}${path}`;
}
