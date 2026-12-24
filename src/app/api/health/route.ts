import { NextResponse } from "next/server";
import { tursoMode } from "@/lib/turso";
import { countBookings } from "@/lib/bookings-store";

// Health check — always returns 200 so platform healthchecks (Render) pass.
// Storage connectivity is reported as informational, non-fatal detail.
//
// Diagnostics are SANITIZED: host names only — never tokens, passwords, or
// full connection URLs.
function safeHost(url: string | undefined): string | null {
  if (!url) return null;
  try {
    // libsql://host.turso.io / file:./path / postgresql://user:pw@host/db
    if (url.startsWith("file:")) return "local-file";
    const parsed = new URL(url.includes("://") ? url : `https://${url}`);
    return parsed.hostname || null;
  } catch {
    return null;
  }
}

export async function GET() {
  const tursoUrl = (process.env.TURSO_DATABASE_URL || "").trim();
  const prismaUrl = (process.env.DATABASE_URL || "").trim();

  let storage: Record<string, unknown> = {
    mode: tursoMode(),
    host: safeHost(tursoUrl),
    table: "bookings",
    connected: false,
  };
  try {
    const counts = await countBookings();
    storage = {
      mode: tursoMode(),
      host: safeHost(tursoUrl),
      table: "bookings",
      connected: true,
      activeBookings: counts.active,
      trashedBookings: counts.trashed,
    };
  } catch (err: any) {
    storage = {
      mode: tursoMode(),
      host: safeHost(tursoUrl),
      table: "bookings",
      connected: false,
      error: err?.message || "bookings storage unreachable",
    };
  }

  // Prisma (Supabase) connectivity — services/reviews/blog/auth storage.
  let prismaInfo: Record<string, unknown> = { host: safeHost(prismaUrl), connected: false };
  try {
    // Lazy import keeps the Prisma engine out of the health path if the app
    // has never used it; count a cheap table as the liveness probe.
    const { db } = await import("@/lib/db");
    const services = await db.service.count();
    prismaInfo = { host: safeHost(prismaUrl), connected: true, services };
  } catch (err: any) {
    prismaInfo = {
      host: safeHost(prismaUrl),
      connected: false,
      error: err?.message || "prisma database unreachable",
    };
  }

  return NextResponse.json(
    {
      status: "ok",
      service: "gadget-repairs-glasgow",
      storage,
      prisma: prismaInfo,
      time: new Date().toISOString(),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
