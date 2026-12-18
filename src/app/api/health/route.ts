import { NextResponse } from "next/server";
import { tursoMode } from "@/lib/turso";
import { countBookings } from "@/lib/bookings-store";

// Health check — always returns 200 so platform healthchecks (Render) pass.
// Turso connectivity is reported as informational, non-fatal detail.
export async function GET() {
  let storage: Record<string, unknown> = { mode: tursoMode(), connected: false };
  try {
    const counts = await countBookings();
    storage = { mode: tursoMode(), connected: true, activeBookings: counts.active, trashedBookings: counts.trashed };
  } catch (err: any) {
    storage = {
      mode: tursoMode(),
      connected: false,
      error: err?.message || "bookings storage unreachable",
    };
  }
  return NextResponse.json({
    status: "ok",
    service: "gadget-repairs-glasgow",
    storage,
    time: new Date().toISOString(),
  });
}
