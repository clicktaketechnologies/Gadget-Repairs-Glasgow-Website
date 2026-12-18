import { NextRequest } from "next/server";
import { getOrigin } from "@/lib/cors";
import { jsonNoStore, serverError } from "@/lib/http";
import { requireAdmin } from "@/lib/auth";
import { createBooking, listBookings, type BookingView } from "@/lib/bookings-store";

// GET /api/admin/bookings?view=active|trash|all&status=&q=
// Returns the bookings for the requested view plus global counts so the UI
// can badge both tabs without extra round-trips. Always no-store.
export async function GET(req: NextRequest) {
  const origin = getOrigin(req);
  const auth = await requireAdmin();
  if (!auth.ok) return jsonNoStore({ error: auth.error }, { status: 401 }, origin);

  const { searchParams } = new URL(req.url);
  const view = (searchParams.get("view") || "active") as BookingView;
  const status = searchParams.get("status");
  const q = searchParams.get("q");

  try {
    const result = await listBookings({
      view: ["active", "trash", "all"].includes(view) ? view : "active",
      status,
      q,
    });
    return jsonNoStore(result, { status: 200 }, origin);
  } catch (err: any) {
    console.error("[admin/bookings] list failed:", err?.message || err);
    return serverError(
      origin,
      `Could not load bookings: ${err?.message || "storage unavailable"}`
    );
  }
}

// POST /api/admin/bookings — manual/walk-in booking created from the admin panel.
export async function POST(req: NextRequest) {
  const origin = getOrigin(req);
  const auth = await requireAdmin();
  if (!auth.ok) return jsonNoStore({ error: auth.error }, { status: 401 }, origin);

  const data = await req.json().catch(() => ({}));
  try {
    const booking = await createBooking({
      customerName: String(data.customerName || "Walk-in customer"),
      email: String(data.email || "walkin@shop.local"),
      phone: String(data.phone || ""),
      deviceType: String(data.deviceType || "Phone"),
      deviceModel: String(data.deviceModel || ""),
      issue: String(data.issue || ""),
      needsCollection: !!data.needsCollection,
      collectionAddr: data.collectionAddr ? String(data.collectionAddr) : null,
      status: data.status || "Pending",
      technicianNotes: data.technicianNotes || null,
      quotedPrice: data.quotedPrice || null,
      finalPrice: data.finalPrice || null,
      source: data.source || "walk-in",
      bookingDate: data.bookingDate || new Date().toISOString().split("T")[0],
      bookingTime: data.bookingTime || "10:30",
    });
    return jsonNoStore({ booking }, { status: 201 }, origin);
  } catch (err: any) {
    console.error("[admin/bookings] create failed:", err?.message || err);
    return serverError(
      origin,
      `Could not save the booking: ${err?.message || "storage unavailable"}`
    );
  }
}
