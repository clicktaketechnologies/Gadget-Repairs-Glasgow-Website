import { NextRequest } from "next/server";
import { getOrigin } from "@/lib/cors";
import { jsonNoStore, serverError } from "@/lib/http";
import { requireAdmin } from "@/lib/auth";
import { createBooking } from "@/lib/bookings-store";

// POST /api/admin/walkin — quick walk-in booking from the admin panel.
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
      needsCollection: false,
      status: data.status || "In Progress",
      technicianNotes: data.technicianNotes || null,
      quotedPrice: data.quotedPrice || null,
      source: "walk-in",
      bookingDate: new Date().toISOString().split("T")[0],
      bookingTime: new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }),
    });
    return jsonNoStore(
      { booking, message: `Walk-in booking created — ticket ${booking.ticketId}` },
      { status: 201 },
      origin
    );
  } catch (err: any) {
    console.error("[admin/walkin] create failed:", err?.message || err);
    return serverError(
      origin,
      `Could not save the walk-in booking: ${err?.message || "storage unavailable"}`
    );
  }
}
