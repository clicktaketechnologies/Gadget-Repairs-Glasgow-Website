// Bookings repository — the SINGLE server-side persistence layer for bookings.
//
// Every booking read/write in the app goes through this module:
//   - public booking form  → POST /api/public/bookings   → createBooking()
//   - ticket tracking      → GET  /api/public/track      → getBookingByTicketId()
//   - admin panel          → /api/admin/bookings*        → list/create/update/trash/restore/delete
//   - dashboard stats      → GET  /api/admin/overview    → getBookingStats()
//
// Storage: Turso (libSQL). Soft-delete columns: is_trashed / trashed_at /
// deleted_at. Rows are never silently dropped: mutations return the affected
// row (or null when the row does not exist) so callers can return proper
// HTTP status codes.
import { ensureBookingsSchema, turso } from "@/lib/turso";

export interface BookingDTO {
  id: string;
  ticketId: string;
  customerName: string;
  email: string;
  phone: string;
  deviceType: string;
  deviceModel: string;
  issue: string;
  needsCollection: boolean;
  collectionAddr: string | null;
  status: string;
  technicianNotes: string | null;
  quotedPrice: string | null;
  finalPrice: string | null;
  source: string;
  bookingDate: string | null;
  bookingTime: string | null;
  isTrashed: boolean;
  trashedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BookingCounts {
  active: number;
  trashed: number;
}

export type BookingView = "active" | "trash" | "all";

interface Row {
  id: string;
  ticket_id: string;
  customer_name: string;
  email: string;
  phone: string;
  device_type: string;
  device_model: string;
  issue: string;
  needs_collection: number | boolean;
  collection_addr: string | null;
  status: string;
  technician_notes: string | null;
  quoted_price: string | null;
  final_price: string | null;
  source: string;
  booking_date: string | null;
  booking_time: string | null;
  is_trashed: number | boolean;
  trashed_at: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

function rowToDTO(r: Row): BookingDTO {
  return {
    id: String(r.id),
    ticketId: String(r.ticket_id ?? ""),
    customerName: String(r.customer_name ?? ""),
    email: String(r.email ?? ""),
    phone: String(r.phone ?? ""),
    deviceType: String(r.device_type ?? ""),
    deviceModel: String(r.device_model ?? ""),
    issue: String(r.issue ?? ""),
    needsCollection: !!r.needs_collection,
    collectionAddr: r.collection_addr ?? null,
    status: String(r.status ?? "Pending"),
    technicianNotes: r.technician_notes ?? null,
    quotedPrice: r.quoted_price ?? null,
    finalPrice: r.final_price ?? null,
    source: String(r.source ?? "online"),
    bookingDate: r.booking_date ?? null,
    bookingTime: r.booking_time ?? null,
    isTrashed: !!r.is_trashed,
    trashedAt: r.trashed_at ?? null,
    deletedAt: r.deleted_at ?? null,
    createdAt: String(r.created_at ?? ""),
    updatedAt: String(r.updated_at ?? ""),
  };
}

const SELECT_COLS = `id, ticket_id, customer_name, email, phone, device_type, device_model,
  issue, needs_collection, collection_addr, status, technician_notes, quoted_price,
  final_price, source, booking_date, booking_time, is_trashed, trashed_at, deleted_at,
  created_at, updated_at`;

function escapeLike(q: string): string {
  return q.replace(/[\\%_]/g, (m) => `\\${m}`);
}

const ALLOWED_UPDATE_FIELDS = new Set([
  "customerName",
  "email",
  "phone",
  "deviceType",
  "deviceModel",
  "issue",
  "needsCollection",
  "collectionAddr",
  "status",
  "technicianNotes",
  "quotedPrice",
  "finalPrice",
  "bookingDate",
  "bookingTime",
]);

export interface CreateBookingInput {
  ticketId?: string;
  customerName: string;
  email: string;
  phone: string;
  deviceType: string;
  deviceModel?: string;
  issue?: string;
  needsCollection?: boolean;
  collectionAddr?: string | null;
  status?: string;
  technicianNotes?: string | null;
  quotedPrice?: string | null;
  finalPrice?: string | null;
  source?: string;
  bookingDate?: string | null;
  bookingTime?: string | null;
}

function newId(): string {
  // cuid-like id, similar shape to what Prisma generated before the migration
  const rand = Math.random().toString(36).slice(2, 10);
  return `c${Date.now().toString(36)}${rand}`;
}

function genTicketId(): string {
  const n = Math.floor(1024 + Math.random() * 8000);
  return `GD-${String(n).padStart(4, "0")}`;
}

async function uniqueTicketId(preferred?: string): Promise<string> {
  const c = turso();
  let tid = preferred && preferred.trim() ? preferred.trim() : genTicketId();
  for (let tries = 0; tries < 25; tries++) {
    const res = await c.execute({
      sql: "SELECT 1 FROM bookings WHERE ticket_id = ? LIMIT 1",
      args: [tid],
    });
    if (res.rows.length === 0) return tid;
    tid = genTicketId();
  }
  // Extremely unlikely: fall back to a time-suffixed ticket id
  return `GD-${Date.now().toString(36).toUpperCase().slice(-6)}`;
}

export async function createBooking(
  input: CreateBookingInput
): Promise<BookingDTO> {
  await ensureBookingsSchema();
  const c = turso();
  const id = newId();
  const ticketId = await uniqueTicketId(input.ticketId);
  const now = new Date().toISOString();
  const ticket = input.ticketId?.trim() ? input.ticketId.trim() : ticketId;

  await c.execute({
    sql: `INSERT INTO bookings (
      id, ticket_id, customer_name, email, phone, device_type, device_model,
      issue, needs_collection, collection_addr, status, technician_notes,
      quoted_price, final_price, source, booking_date, booking_time,
      is_trashed, trashed_at, deleted_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, NULL, ?, ?)`,
    args: [
      id,
      ticketId,
      String(input.customerName || "").slice(0, 120),
      String(input.email || "").slice(0, 160),
      String(input.phone || "").slice(0, 40),
      String(input.deviceType || "Phone").slice(0, 40),
      String(input.deviceModel || "").slice(0, 120),
      String(input.issue || "").slice(0, 1000),
      input.needsCollection ? 1 : 0,
      input.collectionAddr ? String(input.collectionAddr).slice(0, 300) : null,
      input.status || "Pending",
      input.technicianNotes ?? null,
      input.quotedPrice ?? null,
      input.finalPrice ?? null,
      input.source || "online",
      input.bookingDate || new Date().toISOString().split("T")[0],
      input.bookingTime || "10:30",
      now,
      now,
    ],
  });

  const created = await getBookingById(id);
  if (!created) throw new Error("Booking inserted but could not be read back");
  return created;
}

export async function getBookingById(id: string): Promise<BookingDTO | null> {
  await ensureBookingsSchema();
  const res = await turso().execute({
    sql: `SELECT ${SELECT_COLS} FROM bookings WHERE id = ? LIMIT 1`,
    args: [id],
  });
  if (res.rows.length === 0) return null;
  return rowToDTO(res.rows[0] as unknown as Row);
}

export async function getBookingByTicketId(
  ticket: string
): Promise<BookingDTO | null> {
  await ensureBookingsSchema();
  const res = await turso().execute({
    sql: `SELECT ${SELECT_COLS} FROM bookings WHERE UPPER(ticket_id) = ? LIMIT 1`,
    args: [ticket.trim().toUpperCase()],
  });
  if (res.rows.length === 0) return null;
  return rowToDTO(res.rows[0] as unknown as Row);
}

export interface ListBookingsOptions {
  view?: BookingView;
  status?: string | null;
  q?: string | null;
  limit?: number;
}

export interface ListBookingsResult {
  bookings: BookingDTO[];
  counts: BookingCounts;
}

export async function listBookings(
  opts: ListBookingsOptions = {}
): Promise<ListBookingsResult> {
  await ensureBookingsSchema();
  const c = turso();
  const view: BookingView = opts.view ?? "active";

  const where: string[] = [];
  const args: (string | number)[] = [];
  if (view === "active") where.push("is_trashed = 0");
  if (view === "trash") where.push("is_trashed = 1");
  if (opts.status && opts.status !== "all") {
    where.push("status = ?");
    args.push(opts.status);
  }
  if (opts.q && opts.q.trim()) {
    const like = `%${escapeLike(opts.q.trim())}%`;
    where.push(
      `(ticket_id LIKE ? ESCAPE '\\' OR customer_name LIKE ? ESCAPE '\\' OR email LIKE ? ESCAPE '\\' OR phone LIKE ? ESCAPE '\\' OR device_model LIKE ? ESCAPE '\\' OR issue LIKE ? ESCAPE '\\')`
    );
    args.push(like, like, like, like, like, like);
  }

  const sql = `SELECT ${SELECT_COLS} FROM bookings
    ${where.length ? "WHERE " + where.join(" AND ") : ""}
    ORDER BY created_at DESC LIMIT ?`;
  args.push(Math.min(Math.max(opts.limit ?? 200, 1), 500));

  const res = await c.execute({ sql, args });
  const bookings = res.rows.map((r) => rowToDTO(r as unknown as Row));

  const countsRes = await c.execute(
    "SELECT is_trashed, COUNT(*) AS n FROM bookings GROUP BY is_trashed"
  );
  let active = 0;
  let trashed = 0;
  for (const row of countsRes.rows) {
    if (Number(row.is_trashed) === 1) trashed = Number(row.n);
    else active = Number(row.n);
  }

  return { bookings, counts: { active, trashed } };
}

export async function countBookings(): Promise<BookingCounts> {
  await ensureBookingsSchema();
  const res = await turso().execute(
    "SELECT is_trashed, COUNT(*) AS n FROM bookings GROUP BY is_trashed"
  );
  let active = 0;
  let trashed = 0;
  for (const row of res.rows) {
    if (Number(row.is_trashed) === 1) trashed = Number(row.n);
    else active = Number(row.n);
  }
  return { active, trashed };
}

export interface UpdateBookingPatch {
  customerName?: string;
  email?: string;
  phone?: string;
  deviceType?: string;
  deviceModel?: string;
  issue?: string;
  needsCollection?: boolean;
  collectionAddr?: string | null;
  status?: string;
  technicianNotes?: string | null;
  quotedPrice?: string | null;
  finalPrice?: string | null;
  bookingDate?: string | null;
  bookingTime?: string | null;
}

export async function updateBooking(
  id: string,
  patch: UpdateBookingPatch
): Promise<BookingDTO | null> {
  await ensureBookingsSchema();
  const sets: string[] = [];
  const args: (string | number | null)[] = [];

  for (const [key, value] of Object.entries(patch)) {
    if (!ALLOWED_UPDATE_FIELDS.has(key)) continue;
    switch (key) {
      case "needsCollection":
        sets.push("needs_collection = ?");
        args.push(value ? 1 : 0);
        break;
      case "customerName":
        sets.push("customer_name = ?");
        args.push(String(value ?? "").slice(0, 120));
        break;
      case "email":
        sets.push("email = ?");
        args.push(String(value ?? "").slice(0, 160));
        break;
      case "phone":
        sets.push("phone = ?");
        args.push(String(value ?? "").slice(0, 40));
        break;
      case "deviceType":
        sets.push("device_type = ?");
        args.push(String(value ?? "").slice(0, 40));
        break;
      case "deviceModel":
        sets.push("device_model = ?");
        args.push(String(value ?? "").slice(0, 120));
        break;
      case "issue":
        sets.push("issue = ?");
        args.push(String(value ?? "").slice(0, 1000));
        break;
      case "collectionAddr":
        sets.push("collection_addr = ?");
        args.push(value ? String(value).slice(0, 300) : null);
        break;
      case "status":
        sets.push("status = ?");
        args.push(String(value ?? "Pending"));
        break;
      case "technicianNotes":
        sets.push("technician_notes = ?");
        args.push(value ? String(value).slice(0, 2000) : null);
        break;
      case "quotedPrice":
        sets.push("quoted_price = ?");
        args.push(value ? String(value).slice(0, 60) : null);
        break;
      case "finalPrice":
        sets.push("final_price = ?");
        args.push(value ? String(value).slice(0, 60) : null);
        break;
      case "bookingDate":
        sets.push("booking_date = ?");
        args.push(value ? String(value) : null);
        break;
      case "bookingTime":
        sets.push("booking_time = ?");
        args.push(value ? String(value) : null);
        break;
    }
  }

  if (sets.length === 0) {
    return getBookingById(id);
  }

  sets.push("updated_at = ?");
  args.push(new Date().toISOString());
  args.push(id);

  const res = await turso().execute({
    sql: `UPDATE bookings SET ${sets.join(", ")} WHERE id = ?`,
    args,
  });
  if (res.rowsAffected === 0) return null;
  return getBookingById(id);
}

export async function trashBooking(id: string): Promise<BookingDTO | null> {
  await ensureBookingsSchema();
  const now = new Date().toISOString();
  const res = await turso().execute({
    sql: `UPDATE bookings SET is_trashed = 1, trashed_at = ?, deleted_at = NULL, updated_at = ? WHERE id = ?`,
    args: [now, now, id],
  });
  if (res.rowsAffected === 0) return null;
  return getBookingById(id);
}

export async function restoreBooking(id: string): Promise<BookingDTO | null> {
  await ensureBookingsSchema();
  const res = await turso().execute({
    sql: `UPDATE bookings SET is_trashed = 0, trashed_at = NULL, deleted_at = NULL, updated_at = ? WHERE id = ?`,
    args: [new Date().toISOString(), id],
  });
  if (res.rowsAffected === 0) return null;
  return getBookingById(id);
}

/** Permanent delete — the row is removed from the database. */
export async function permanentDeleteBooking(id: string): Promise<boolean> {
  await ensureBookingsSchema();
  const res = await turso().execute({
    sql: "DELETE FROM bookings WHERE id = ?",
    args: [id],
  });
  return res.rowsAffected > 0;
}

export interface BulkActionResult {
  updated: number;
  failed: string[];
}

export async function bulkAction(
  ids: string[],
  action: "trash" | "restore" | "delete" | "status",
  status?: string
): Promise<BulkActionResult> {
  let updated = 0;
  const failed: string[] = [];
  for (const id of ids) {
    try {
      let ok = false;
      if (action === "trash") ok = (await trashBooking(id)) !== null;
      else if (action === "restore") ok = (await restoreBooking(id)) !== null;
      else if (action === "delete") ok = await permanentDeleteBooking(id);
      else if (action === "status")
        ok = (await updateBooking(id, { status: status || "Pending" })) !== null;
      if (ok) updated++;
      else failed.push(id);
    } catch {
      failed.push(id);
    }
  }
  return { updated, failed };
}

export interface BookingStats {
  kpis: {
    total: number;
    pending: number;
    inProgress: number;
    ready: number;
    completed: number;
    revenue: number;
  };
  trend: { date: string; Pending: number; "In Progress": number; Ready: number; Completed: number }[];
  deviceTypes: { name: string; value: number }[];
  recentBookings: BookingDTO[];
}

/** Dashboard statistics (trashed bookings are excluded). */
export async function getBookingStats(): Promise<BookingStats> {
  await ensureBookingsSchema();
  const c = turso();

  const statusRes = await c.execute(
    `SELECT status, COUNT(*) AS n FROM bookings WHERE is_trashed = 0 GROUP BY status`
  );
  const byStatus: Record<string, number> = {};
  for (const r of statusRes.rows) {
    byStatus[String(r.status)] = Number(r.n);
  }

  const revenueRes = await c.execute(
    `SELECT final_price FROM bookings WHERE is_trashed = 0 AND status = 'Completed' AND final_price IS NOT NULL`
  );
  let revenue = 0;
  for (const r of revenueRes.rows) {
    const m = String(r.final_price || "").match(/£?([\d.]+)/);
    if (m) revenue += parseFloat(m[1]);
  }

  const deviceRes = await c.execute(
    `SELECT device_type, COUNT(*) AS n FROM bookings WHERE is_trashed = 0 GROUP BY device_type ORDER BY n DESC`
  );
  const deviceTypes = deviceRes.rows.map((r) => ({
    name: String(r.device_type || "Other"),
    value: Number(r.n),
  }));

  const recentRes = await c.execute({
    sql: `SELECT ${SELECT_COLS} FROM bookings WHERE is_trashed = 0 ORDER BY created_at DESC LIMIT 6`,
    args: [],
  });
  const recentBookings = recentRes.rows.map((r) => rowToDTO(r as unknown as Row));

  // 14-day trend based on the UTC date part of created_at (ISO strings)
  const trendRes = await c.execute(
    `SELECT substr(created_at, 1, 10) AS day, status, COUNT(*) AS n
     FROM bookings
     WHERE is_trashed = 0 AND created_at >= ?
     GROUP BY day, status`,
    [new Date(Date.now() - 13 * 86400000).toISOString()]
  );
  const dayMap = new Map<string, Record<string, number>>();
  for (const r of trendRes.rows) {
    const day = String(r.day);
    if (!dayMap.has(day)) dayMap.set(day, {});
    dayMap.get(day)![String(r.status)] = Number(r.n);
  }
  const trend: BookingStats["trend"] = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000);
    const iso = d.toISOString().split("T")[0];
    const entry = dayMap.get(iso) || {};
    trend.push({
      date: d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }),
      Pending: entry["Pending"] || 0,
      "In Progress": entry["In Progress"] || 0,
      Ready: entry["Ready"] || 0,
      Completed: entry["Completed"] || 0,
    });
  }

  const total = Object.values(byStatus).reduce((a, b) => a + b, 0);
  return {
    kpis: {
      total,
      pending: byStatus["Pending"] || 0,
      inProgress: byStatus["In Progress"] || 0,
      ready: byStatus["Ready"] || 0,
      completed: byStatus["Completed"] || 0,
      revenue: Math.round(revenue),
    },
    trend,
    deviceTypes,
    recentBookings,
  };
}
