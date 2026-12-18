import { NextRequest } from "next/server";
import { getOrigin } from "@/lib/cors";
import { jsonNoStore, serverError } from "@/lib/http";
import { requireAdmin } from "@/lib/auth";
import { getBookingStats } from "@/lib/bookings-store";

// GET /api/admin/overview — dashboard KPIs, 14-day trend, device breakdown.
// Booking numbers now come from Turso (trashed bookings excluded) so the
// dashboard always matches /admin/bookings.
export async function GET(req: NextRequest) {
  const origin = getOrigin(req);
  const auth = await requireAdmin();
  if (!auth.ok) return jsonNoStore({ error: auth.error }, { status: 401 }, origin);

  try {
    const stats = await getBookingStats();
    return jsonNoStore(stats, { status: 200 }, origin);
  } catch (err: any) {
    console.error("[admin/overview] stats failed:", err?.message || err);
    return serverError(
      origin,
      `Could not load booking statistics: ${err?.message || "storage unavailable"}`
    );
  }
}
