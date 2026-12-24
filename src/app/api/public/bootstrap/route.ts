import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { setCorsHeaders, getOrigin } from "@/lib/cors";

export async function GET(req: NextRequest) {
  const [branding, settings] = await Promise.all([
    db.branding.findUnique({ where: { id: "singleton" } }),
    db.siteSettings.findUnique({ where: { id: "singleton" } }),
  ]);
  const res = NextResponse.json({ branding, settings });
  // Branding/settings are editable in the admin panel — responses must never
  // be cached so updates (e.g. a new logo) appear on every device immediately.
  res.headers.set("Cache-Control", "no-store");
  return setCorsHeaders(res, getOrigin(req));
}
