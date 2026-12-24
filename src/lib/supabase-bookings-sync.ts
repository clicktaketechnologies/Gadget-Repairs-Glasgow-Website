// Server-only: idempotent one-way sync Supabase (Prisma) → Turso (libSQL).
//
// This is the server-side twin of scripts/migrate-bookings-to-turso.ts. It
// runs INSIDE the deployed backend, where BOTH credentials already exist:
//   - Prisma DATABASE_URL (Supabase PostgreSQL) — the legacy booking source
//   - TURSO_DATABASE_URL + TURSO_AUTH_TOKEN      — the live booking store
//
// Idempotency (same contract as the script):
//   - upsert by id: ON CONFLICT(id) DO UPDATE ... WHERE excluded.updated_at > bookings.updated_at
//     → re-running never overwrites newer edits made in Turso
//     → a booking trashed in Turso AFTER an earlier sync is NOT resurrected
//       (the conflict update never touches is_trashed)
//   - unchanged rows are skipped entirely (rowsAffected === 0)
//
// Exposed via POST /api/admin/bookings/sync-supabase (admin-authenticated) so
// the migration can be triggered from the admin panel without shell access.
import { db } from "@/lib/db";
import { ensureBookingsSchema, turso } from "@/lib/turso";
import { countBookings } from "@/lib/bookings-store";

export interface SupabaseSyncResult {
  sourceCount: number; // rows found in the legacy Supabase table
  inserted: number;
  updated: number;
  skipped: number; // already present with same/newer data
  failed: number;
  counts: { active: number; trashed: number }; // Turso counts after sync
}

const UPSERT_SQL = `INSERT INTO bookings (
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

export async function syncSupabaseBookingsToTurso(): Promise<SupabaseSyncResult> {
  await ensureBookingsSchema();

  // Source: legacy bookings table in the Prisma database (Supabase).
  const rows = await db.booking.findMany({ orderBy: { createdAt: "asc" } });

  const c = turso();
  let inserted = 0;
  let updated = 0;
  let skipped = 0;
  let failed = 0;

  for (const r of rows) {
    try {
      const pre = await c.execute({
        sql: "SELECT 1 FROM bookings WHERE id = ? LIMIT 1",
        args: [r.id],
      });
      const res = await c.execute({
        sql: UPSERT_SQL,
        args: [
          r.id,
          r.ticketId,
          String(r.customerName || "").slice(0, 120),
          String(r.email || "").slice(0, 160),
          String(r.phone || "").slice(0, 40),
          String(r.deviceType || "").slice(0, 40),
          String(r.deviceModel || "").slice(0, 120),
          String(r.issue || "").slice(0, 1000),
          r.needsCollection ? 1 : 0,
          r.collectionAddr || null,
          r.status || "Pending",
          r.technicianNotes || null,
          r.quotedPrice || null,
          r.finalPrice || null,
          r.source || "online",
          r.bookingDate || null,
          r.bookingTime || null,
          r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt),
          r.updatedAt instanceof Date ? r.updatedAt.toISOString() : String(r.updatedAt),
        ],
      });
      if (res.rowsAffected > 0) {
        if (pre.rows.length > 0) updated++;
        else inserted++;
      } else {
        skipped++;
      }
    } catch {
      failed++;
    }
  }

  const counts = await countBookings();
  return { sourceCount: rows.length, inserted, updated, skipped, failed, counts };
}
