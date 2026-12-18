import { NextRequest } from "next/server";
import { getOrigin } from "@/lib/cors";
import { jsonNoStore } from "@/lib/http";
import { getBookingByTicketId } from "@/lib/bookings-store";

// GET /api/public/track?ticketId=GD-1234
// Reads from Turso. Trashed/deleted bookings are not trackable by customers.
export async function GET(req: NextRequest) {
  const origin = getOrigin(req);
  const { searchParams } = new URL(req.url);
  const tid = (searchParams.get("ticketId") || "").trim().toUpperCase();
  if (!tid) {
    return jsonNoStore({ error: "Ticket ID required" }, { status: 400 }, origin);
  }
  try {
    const booking = await getBookingByTicketId(tid);
    if (!booking || booking.isTrashed || booking.deletedAt) {
      return jsonNoStore(
        { error: "No booking found with that ticket ID" },
        { status: 404 },
        origin
      );
    }
    return jsonNoStore({ booking }, { status: 200 }, origin);
  } catch (err: any) {
    console.error("[public/track] lookup failed:", err?.message || err);
    return jsonNoStore(
      { error: "Tracking is temporarily unavailable. Please try again shortly." },
      { status: 503 },
      origin
    );
  }
}
