import { NextRequest } from "next/server";
import { getOrigin } from "@/lib/cors";
import { jsonNoStore, serverError } from "@/lib/http";
import { requireAdmin } from "@/lib/auth";
import { bulkAction } from "@/lib/bookings-store";

// POST /api/admin/bookings/bulk
// Body: { ids: string[], action: "trash" | "restore" | "delete" | "status", status?: string }
export async function POST(req: NextRequest) {
  const origin = getOrigin(req);
  const auth = await requireAdmin();
  if (!auth.ok) return jsonNoStore({ error: auth.error }, { status: 401 }, origin);

  const data = await req.json().catch(() => ({}));
  const ids: string[] = Array.isArray(data.ids) ? data.ids.map(String) : [];
  const action = data.action as "trash" | "restore" | "delete" | "status";

  if (ids.length === 0) {
    return jsonNoStore({ error: "No booking ids provided" }, { status: 400 }, origin);
  }
  if (!["trash", "restore", "delete", "status"].includes(action)) {
    return jsonNoStore({ error: `Invalid action: ${data.action}` }, { status: 400 }, origin);
  }
  if (action === "status" && !data.status) {
    return jsonNoStore({ error: "Missing status for bulk status change" }, { status: 400 }, origin);
  }

  try {
    const result = await bulkAction(ids, action, data.status);
    return jsonNoStore(
      {
        ...result,
        message: `${result.updated} booking${result.updated === 1 ? "" : "s"} ${
          action === "trash"
            ? "moved to trash"
            : action === "restore"
            ? "restored"
            : action === "delete"
            ? "permanently deleted"
            : `marked as ${data.status}`
        }${result.failed.length ? `, ${result.failed.length} failed` : ""}`,
      },
      { status: result.failed.length > 0 ? 207 : 200 },
      origin
    );
  } catch (err: any) {
    console.error("[admin/bookings/bulk] failed:", err?.message || err);
    return serverError(origin);
  }
}
