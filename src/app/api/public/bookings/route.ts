import { NextRequest } from "next/server";
import { getOrigin } from "@/lib/cors";
import { jsonNoStore, serverError } from "@/lib/http";
import { createBooking } from "@/lib/bookings-store";

// POST /api/public/bookings — booking form submission.
// Writes to Turso and returns the persisted row. Errors are surfaced with
// real HTTP status codes (no more fake-success fallbacks).
export async function POST(req: NextRequest) {
  const origin = getOrigin(req);
  const data = await req.json().catch(() => ({}));

  const required = ["customerName", "email", "phone", "deviceType", "deviceModel", "issue"];
  for (const f of required) {
    if (!data[f]) {
      return jsonNoStore(
        { error: `Missing field: ${f}` },
        { status: 400 },
        origin
      );
    }
  }

  try {
    const booking = await createBooking({
      customerName: String(data.customerName),
      email: String(data.email),
      phone: String(data.phone),
      deviceType: String(data.deviceType),
      deviceModel: String(data.deviceModel),
      issue: String(data.issue),
      needsCollection: !!data.needsCollection,
      collectionAddr: data.collectionAddr ? String(data.collectionAddr) : null,
      status: "Pending",
      source: "online",
      bookingDate: data.bookingDate || new Date().toISOString().split("T")[0],
      bookingTime: data.bookingTime || "10:30",
    });
    return jsonNoStore(
      {
        booking,
        message: `Booking received! Your ticket ID is ${booking.ticketId}`,
      },
      { status: 201 },
      origin
    );
  } catch (err: any) {
    console.error("[public/bookings] create failed:", err?.message || err);
    return serverError(
      origin,
      `Could not save the booking: ${err?.message || "storage unavailable"}`
    );
  }
}
