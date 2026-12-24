import { NextRequest } from "next/server";
import { getOrigin } from "@/lib/cors";
import { jsonNoStore, serverError } from "@/lib/http";
import { requireAdmin } from "@/lib/auth";
import { syncSupabaseBookingsToTurso } from "@/lib/supabase-bookings-sync";

// POST /api/admin/bookings/sync-supabase
//
// One-shot, idempotent import of the legacy Supabase (Prisma) bookings into
// the live Turso store. Safe to re-run any time: newer Turso edits always win
// and trashed rows are never resurrected (see src/lib/supabase-bookings-sync.ts).
//
// Use case: the Supabase → Turso migration completed on the server side
// without shell access (the Turso token lives only in the hosting env).
export async function POST(req: NextRequest) {
  const origin = getOrigin(req);
  const auth = await requireAdmin();
  if (!auth.ok) return jsonNoStore({ error: auth.error }, { status: 401 }, origin);

  try {
    const result = await syncSupabaseBookingsToTurso();
    if (result.failed > 0) {
      return jsonNoStore(
        {
          error: `Sync partially failed: ${result.failed} of ${result.sourceCount} rows could not be written. Check the server logs and re-run.`,
          result,
        },
        { status: 500 },
        origin
      );
    }
    return jsonNoStore(
      {
        message:
          result.sourceCount === 0
            ? "No bookings found in the legacy Supabase table — nothing to import."
            : `Imported ${result.sourceCount} booking(s): ${result.inserted} new, ${result.updated} updated, ${result.skipped} unchanged.`,
        result,
      },
      { status: 200 },
      origin
    );
  } catch (err: any) {
    console.error("[admin/bookings/sync-supabase] failed:", err?.message || err);
    return serverError(
      origin,
      `Supabase → Turso sync failed: ${err?.message || "storage unavailable"}`
    );
  }
}
