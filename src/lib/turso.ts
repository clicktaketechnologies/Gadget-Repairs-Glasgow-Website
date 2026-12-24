// Server-only Turso (libSQL) client.
//
// SECURITY: this module must NEVER be imported from a client component —
// it reads TURSO_AUTH_TOKEN from the server environment. Only the API
// routes under src/app/api may use it (they are always server-side).
//
// Environment resolution:
// - TURSO_DATABASE_URL = libsql://... (remote, production) or file:... (local)
// - TURSO_AUTH_TOKEN   = required for libsql:// URLs (Render dashboard env var)
//
// Behaviour:
// - Production (NODE_ENV=production) with a remote URL but a missing/placeholder
//   token → hard error with an actionable message (no silent fallbacks).
// - Development with a remote URL but no token → falls back to a local
//   file-backed libSQL database so the app still runs offline, with a
//   loud console warning.
import { createClient, type Client } from "@libsql/client";

export type TursoMode = "remote" | "local-file";

interface TursoConfig {
  url: string;
  authToken?: string;
  mode: TursoMode;
}

function isPlaceholderToken(token: string): boolean {
  if (!token) return true;
  const t = token.trim();
  if (!t) return true;
  if (t.startsWith("<") || t.endsWith(">")) return true;
  const lower = t.toLowerCase();
  return (
    lower.includes("rotate_and_paste") ||
    lower.includes("paste_new_token") ||
    lower.includes("your-token") ||
    lower === "placeholder"
  );
}

export function resolveTursoConfig(): TursoConfig {
  const rawUrl = (process.env.TURSO_DATABASE_URL || "").trim();
  const rawToken = (process.env.TURSO_AUTH_TOKEN || "").trim();
  const isRemote = rawUrl.startsWith("libsql://") || rawUrl.startsWith("https://");

  // No URL configured at all.
  if (!rawUrl) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "TURSO_DATABASE_URL is not set. Add TURSO_DATABASE_URL (libsql://…) to the environment before starting the server."
      );
    }
    return { url: "file:./db/turso-bookings.db", mode: "local-file" };
  }

  // Remote URL requires an auth token.
  if (isRemote && isPlaceholderToken(rawToken)) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "TURSO_AUTH_TOKEN is missing or still a placeholder. Generate a token in the Turso dashboard (turso db tokens create gadgetrepairsglasgow-techrepairglasgow) and set it as TURSO_AUTH_TOKEN in the hosting environment."
      );
    }
    console.warn(
      "[turso] TURSO_DATABASE_URL is remote but TURSO_AUTH_TOKEN is not set — using local file DB (development fallback). Bookings will NOT be stored in Turso until a real token is provided."
    );
    return { url: "file:./db/turso-bookings.db", mode: "local-file" };
  }

  return {
    url: rawUrl,
    authToken: isPlaceholderToken(rawToken) ? undefined : rawToken,
    mode: isRemote ? "remote" : "local-file",
  };
}

const globalForTurso = globalThis as unknown as {
  __grgTursoClient?: Client;
  __grgTursoMode?: TursoMode;
};

export function turso(): Client {
  if (globalForTurso.__grgTursoClient) return globalForTurso.__grgTursoClient;
  const cfg = resolveTursoConfig();
  const client = createClient({ url: cfg.url, authToken: cfg.authToken });
  globalForTurso.__grgTursoClient = client;
  globalForTurso.__grgTursoMode = cfg.mode;
  return client;
}

export function tursoMode(): TursoMode {
  if (globalForTurso.__grgTursoMode) return globalForTurso.__grgTursoMode;
  try {
    return resolveTursoConfig().mode;
  } catch {
    return "remote";
  }
}

/**
 * Creates the bookings table + indexes if they do not exist.
 * Cached per process — the DDL runs at most once per server instance.
 */
const globalForSchema = globalThis as unknown as {
  __grgTursoSchema?: Promise<void>;
};

export function ensureBookingsSchema(): Promise<void> {
  if (!globalForSchema.__grgTursoSchema) {
    globalForSchema.__grgTursoSchema = (async () => {
      const c = turso();
      await c.batch(
        [
          `CREATE TABLE IF NOT EXISTS bookings (
            id TEXT PRIMARY KEY,
            ticket_id TEXT NOT NULL UNIQUE,
            customer_name TEXT NOT NULL,
            email TEXT NOT NULL,
            phone TEXT NOT NULL DEFAULT '',
            device_type TEXT NOT NULL DEFAULT '',
            device_model TEXT NOT NULL DEFAULT '',
            issue TEXT NOT NULL DEFAULT '',
            needs_collection INTEGER NOT NULL DEFAULT 0,
            collection_addr TEXT,
            status TEXT NOT NULL DEFAULT 'Pending',
            technician_notes TEXT,
            quoted_price TEXT,
            final_price TEXT,
            source TEXT NOT NULL DEFAULT 'online',
            booking_date TEXT,
            booking_time TEXT,
            is_trashed INTEGER NOT NULL DEFAULT 0,
            trashed_at TEXT,
            deleted_at TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          )`,
          `CREATE INDEX IF NOT EXISTS idx_bookings_trashed ON bookings (is_trashed, created_at DESC)`,
          `CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings (status)`,
          `CREATE INDEX IF NOT EXISTS idx_bookings_created_at ON bookings (created_at DESC)`,
          `CREATE INDEX IF NOT EXISTS idx_bookings_email ON bookings (email)`,
        ],
        "write"
      );
    })().catch((err) => {
      // Allow a later retry if schema creation failed (e.g. transient network).
      globalForSchema.__grgTursoSchema = undefined;
      throw err;
    });
  }
  return globalForSchema.__grgTursoSchema;
}
