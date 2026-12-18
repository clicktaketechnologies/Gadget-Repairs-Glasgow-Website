// Migrate existing bookings into Turso (libSQL).
//
// Sources (pick one):
//   1. Prisma database (Supabase PostgreSQL or local SQLite) via DATABASE_URL — default
//   2. A JSON file: --from-file bookings-export.json  (array of booking objects,
//      camelCase fields as returned by the admin API)
//
// Target: Turso via TURSO_DATABASE_URL + TURSO_AUTH_TOKEN (or CLI overrides).
//
// Idempotent: rows are upserted by id with
//   ON CONFLICT(id) DO UPDATE ... WHERE excluded.updated_at > bookings.updated_at
// so re-running never overwrites newer edits made in Turso (e.g. a booking
// trashed after an earlier migration run is NOT resurrected), and unchanged
// rows are skipped entirely.
//
// Usage:
//   DATABASE_URL="postgresql://..." TURSO_DATABASE_URL="libsql://..." \
//   TURSO_AUTH_TOKEN="..." bun scripts/migrate-bookings-to-turso.ts [--dry-run] [--from-file x.json]
//
import { createClient } from "@libsql/client";
import { readFileSync } from "node:fs";

const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const fileFlagIdx = args.indexOf("--from-file");
const FROM_FILE = fileFlagIdx !== -1 ? args[fileFlagIdx + 1] : null;
const urlFlagIdx = args.indexOf("--target-url");
const tokenFlagIdx = args.indexOf("--target-token");

const TARGET_URL = (urlFlagIdx !== -1 ? args[urlFlagIdx + 1] : process.env.TURSO_DATABASE_URL || "").trim();
const TARGET_TOKEN = (tokenFlagIdx !== -1 ? args[tokenFlagIdx + 1] : process.env.TURSO_AUTH_TOKEN || "").trim();

function fail(msg: string): never {
  console.error(`\n✗ ${msg}\n`);
  process.exit(1);
}

if (!TARGET_URL) {
  fail("Target missing: set TURSO_DATABASE_URL (libsql://…) or pass --target-url");
}
if (TARGET_URL.startsWith("libsql://") && !TARGET_TOKEN) {
  fail("Target missing: set TURSO_AUTH_TOKEN for remote libsql:// URLs (turso db tokens create …)");
}

interface SourceBooking {
  id: string;
  ticketId: string;
  customerName: string;
  email: string;
  phone: string;
  deviceType: string;
  deviceModel: string;
  issue: string;
  needsCollection: boolean;
  collectionAddr: string | null;
  status: string;
  technicianNotes: string | null;
  quotedPrice: string | null;
  finalPrice: string | null;
  source: string;
  bookingDate: string | null;
  bookingTime: string | null;
  createdAt: string;
  updatedAt: string;
}

async function fromPrisma(): Promise<SourceBooking[]> {
  const { PrismaClient } = await import("@prisma/client");
  const prisma = new PrismaClient();
  try {
    const rows = await prisma.booking.findMany({ orderBy: { createdAt: "asc" } });
    return rows.map((r) => ({
      ...r,
      createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt),
      updatedAt: r.updatedAt instanceof Date ? r.updatedAt.toISOString() : String(r.updatedAt),
    })) as SourceBooking[];
  } finally {
    await prisma.$disconnect().catch(() => {});
  }
}

function fromJsonFile(path: string): SourceBooking[] {
  const raw = JSON.parse(readFileSync(path, "utf-8"));
  if (!Array.isArray(raw)) fail(`--from-file ${path} must contain a JSON array of bookings`);
  return raw as SourceBooking[];
}

const INSERT_SQL = `INSERT INTO bookings (
  id, ticket_id, customer_name, email, phone, device_type, device_model,
  issue, needs_collection, collection_addr, status, technician_notes,
  quoted_price, final_price, source, booking_date, booking_time,
  is_trashed, trashed_at, deleted_at, created_at, updated_at
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, NULL, ?, ?)
ON CONFLICT(id) DO UPDATE SET
  ticket_id = excluded.ticket_id,
  customer_name = excluded.customer_name,
  email = excluded.email,
  phone = excluded.phone,
  device_type = excluded.device_type,
  device_model = excluded.device_model,
  issue = excluded.issue,
  needs_collection = excluded.needs_collection,
  collection_addr = excluded.collection_addr,
  status = excluded.status,
  technician_notes = excluded.technician_notes,
  quoted_price = excluded.quoted_price,
  final_price = excluded.final_price,
  source = excluded.source,
  booking_date = excluded.booking_date,
  booking_time = excluded.booking_time,
  updated_at = excluded.updated_at
WHERE excluded.updated_at > bookings.updated_at`;

async function main() {
  console.log("── Bookings → Turso migration ─────────────────────────────");
  console.log(`Target: ${TARGET_URL}`);
  console.log(`Mode:   ${DRY_RUN ? "DRY RUN (no writes)" : "WRITE"}`);

  const bookings = FROM_FILE ? fromJsonFile(FROM_FILE) : await fromPrisma();
  console.log(`Source: ${FROM_FILE || "Prisma DATABASE_URL"} → ${bookings.length} booking(s) found`);

  if (bookings.length === 0) {
    console.log("Nothing to migrate.");
    return;
  }

  const target = createClient({
    url: TARGET_URL,
    authToken: TARGET_TOKEN || undefined,
  });

  // Ensure schema exists on the target
  await target.batch(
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
  console.log("Schema verified (bookings table + indexes).");

  let inserted = 0;
  let updated = 0;
  let skipped = 0;
  let failed = 0;

  for (const b of bookings) {
    if (!b.id || !b.ticketId) {
      console.warn(`  ! skipping malformed booking (missing id/ticketId): ${JSON.stringify(b).slice(0, 80)}`);
      failed++;
      continue;
    }
    const args = [
      b.id,
      b.ticketId,
      String(b.customerName || "").slice(0, 120),
      String(b.email || "").slice(0, 160),
      String(b.phone || "").slice(0, 40),
      String(b.deviceType || "").slice(0, 40),
      String(b.deviceModel || "").slice(0, 120),
      String(b.issue || "").slice(0, 1000),
      b.needsCollection ? 1 : 0,
      b.collectionAddr || null,
      b.status || "Pending",
      b.technicianNotes || null,
      b.quotedPrice || null,
      b.finalPrice || null,
      b.source || "online",
      b.bookingDate || null,
      b.bookingTime || null,
      b.createdAt || new Date().toISOString(),
      b.updatedAt || new Date().toISOString(),
    ];

    if (DRY_RUN) {
      console.log(`  → would upsert ${b.ticketId} (${b.customerName || "?"}) [${b.id}]`);
      inserted++;
      continue;
    }

    try {
      // Check prior existence BEFORE the upsert so the report classifies correctly
      const pre = await target.execute({
        sql: "SELECT 1 FROM bookings WHERE id = ? LIMIT 1",
        args: [b.id],
      });
      const res = await target.execute({ sql: INSERT_SQL, args });
      if (res.rowsAffected > 0) {
        if (pre.rows.length > 0) updated++;
        else inserted++;
      } else {
        skipped++;
      }
    } catch (err: any) {
      console.error(`  ! failed ${b.ticketId}: ${err?.message || err}`);
      failed++;
    }
  }

  console.log("───────────────────────────────────────────────────────────");
  console.log(
    `${DRY_RUN ? "Would upsert" : "Inserted"}: ${inserted} | ${
      DRY_RUN ? "" : `Updated: ${updated} | Unchanged/skipped: ${skipped} | `
    }Failed: ${failed}`
  );
  if (failed > 0) process.exitCode = 2;
}

main().catch((err) => fail(err?.message || String(err)));
