import { NextRequest } from "next/server";
import { getOrigin } from "@/lib/cors";
import { jsonNoStore, serverError } from "@/lib/http";
import { requireAdmin } from "@/lib/auth";
import {
  getBookingById,
  permanentDeleteBooking,
  restoreBooking,
  trashBooking,
  updateBooking,
  type BookingDTO,
} from "@/lib/bookings-store";

type Params = { params: Promise<{ id: string }> };

// GET /api/admin/bookings/[id]
export async function GET(req: NextRequest, { params }: Params) {
  const origin = getOrigin(req);
  const auth = await requireAdmin();
  if (!auth.ok) return jsonNoStore({ error: auth.error }, { status: 401 }, origin);
  const { id } = await params;
  try {
    const booking = await getBookingById(id);
    if (!booking) return jsonNoStore({ error: "Booking not found" }, { status: 404 }, origin);
    return jsonNoStore({ booking }, { status: 200 }, origin);
  } catch (err: any) {
    console.error("[admin/bookings/id] get failed:", err?.message || err);
    return serverError(origin);
  }
}

// PATCH /api/admin/bookings/[id]
// Body: { action?: "trash" | "restore", ...booking fields }
// - action "trash"   → soft delete (is_trashed = 1, trashed_at = now)
// - action "restore" → back to active (is_trashed = 0)
// - otherwise        → field update (status, notes, prices, …)
export async function PATCH(req: NextRequest, { params }: Params) {
  const origin = getOrigin(req);
  const auth = await requireAdmin();
  if (!auth.ok) return jsonNoStore({ error: auth.error }, { status: 401 }, origin);
  const { id } = await params;
  const data = await req.json().catch(() => ({}));

  try {
    let booking: BookingDTO | null = null;
    if (data.action === "trash") {
      booking = await trashBooking(id);
    } else if (data.action === "restore") {
      booking = await restoreBooking(id);
    } else {
      booking = await updateBooking(id, data);
    }

    if (!booking) {
      return jsonNoStore(
        { error: "Booking not found (it may have been permanently deleted)" },
        { status: 404 },
        origin
      );
    }
    return jsonNoStore({ booking }, { status: 200 }, origin);
  } catch (err: any) {
    console.error("[admin/bookings/id] patch failed:", err?.message || err);
    return serverError(
      origin,
      `Could not update the booking: ${err?.message || "storage unavailable"}`
    );
  }
}

// DELETE /api/admin/bookings/[id] — PERMANENT delete.
// Removes the row from the database entirely (the UI asks for confirmation).
// Trash/restore is PATCH { action: "trash" | "restore" } instead.
export async function DELETE(req: NextRequest, { params }: Params) {
  const origin = getOrigin(req);
  const auth = await requireAdmin();
  if (!auth.ok) return jsonNoStore({ error: auth.error }, { status: 401 }, origin);
  const { id } = await params;
  try {
    const ok = await permanentDeleteBooking(id);
    if (!ok) {
      return jsonNoStore(
        { error: "Booking not found — nothing to delete" },
        { status: 404 },
        origin
      );
    }
    return jsonNoStore({ ok: true, id, message: "Booking permanently deleted" }, { status: 200 }, origin);
  } catch (err: any) {
    console.error("[admin/bookings/id] delete failed:", err?.message || err);
    return serverError(
      origin,
      `Could not delete the booking: ${err?.message || "storage unavailable"}`
    );
  }
}
