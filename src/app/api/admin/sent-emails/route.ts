import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { getOrigin } from "@/lib/cors";
import { jsonNoStore } from "@/lib/http";
import { requireAdmin } from "@/lib/auth";
import { getBookingById, type BookingDTO } from "@/lib/bookings-store";

// POST /api/admin/sent-emails — queue/send a customer email for a booking.
// The booking is looked up in Turso (bookings storage); SMTP settings stay
// in the Prisma database.
export async function POST(req: NextRequest) {
  const origin = getOrigin(req);
  const auth = await requireAdmin();
  if (!auth.ok) return jsonNoStore({ error: auth.error }, { status: 401 }, origin);
  const { bookingId, subject, body } = await req.json().catch(() => ({}));

  let booking: BookingDTO | null = null;
  try {
    booking = await getBookingById(String(bookingId || ""));
  } catch (err: any) {
    console.error("[admin/sent-emails] booking lookup failed:", err?.message || err);
    return jsonNoStore(
      { error: "Could not look up the booking — bookings storage unavailable." },
      { status: 503 },
      origin
    );
  }
  if (!booking) return jsonNoStore({ error: "Booking not found" }, { status: 404 }, origin);

  const settings = await db.emailSettings.findUnique({ where: { id: "singleton" } }).catch(() => null);
  let status = "queued";
  if (settings && settings.enabled && settings.host && settings.user) {
    try {
      const nodemailer = await import("nodemailer");
      const transporter = nodemailer.createTransport({
        host: settings.host, port: settings.port, secure: settings.secure,
        auth: { user: settings.user, pass: settings.password || "" },
      });
      await transporter.sendMail({
        from: `"${settings.fromName}" <${settings.fromEmail}>`,
        to: booking.email,
        subject: subject || `Update on your repair ${booking.ticketId}`,
        text: body,
        html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto">${String(body || "").replace(/\n/g, "<br>")}</div>`,
      });
      status = "sent";
    } catch { status = "failed"; }
  }
  await db.sentEmail.create({
    data: { toEmail: booking.email, subject: subject || `Update on your repair ${booking.ticketId}`, body, status, relatedBookingId: booking.id },
  });
  return jsonNoStore({ message: status === "sent" ? "Email sent" : status === "failed" ? "Email failed to send" : "Email queued (SMTP not enabled)", status }, { status: 200 }, origin);
}
