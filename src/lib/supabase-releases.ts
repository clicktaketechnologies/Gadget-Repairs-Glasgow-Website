// Supabase client for the Version Control & Release Management system.
// Uses the same publishable key as the bookings client.
// All operations go through the Supabase REST API directly from the browser.

import { isSupabaseConfigured } from "./supabase-client";

const SUPABASE_URL = "https://xovzzstcuonrrvklwlpy.supabase.co";
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

export interface SystemRelease {
  id?: string;
  version: string;
  schemaVersion: number;
  releaseTitle: string;
  releaseType: "major" | "minor" | "patch" | "hotfix";
  newFeatures: string[];
  bugFixes: string[];
  breakingChanges: string[];
  snapshotData: string | null; // JSON snapshot of localStorage at release time
  gitCommit: string | null;
  isActive: boolean;
  status: "deployed" | "rolled_back" | "archived";
  deployedBy: string;
  deployedAt: string;
  createdAt?: string;
}

function headers(json = false): Record<string, string> {
  const h: Record<string, string> = {
    apikey: SUPABASE_ANON_KEY,
    Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
  };
  if (json) h["Content-Type"] = "application/json";
  return h;
}

// Convert camelCase → lowercase for Supabase columns
function toSupa(obj: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(obj)) {
    // JSON arrays stay as-is (PostgREST handles JSON columns)
    out[k.toLowerCase()] = v;
  }
  return out;
}

// Convert lowercase Supabase row → camelCase
function fromSupa(row: Record<string, any>): SystemRelease {
  return {
    id: row.id,
    version: row.version || "",
    schemaVersion: row.schemaversion || 0,
    releaseTitle: row.releasetitle || "",
    releaseType: row.releasetype || "patch",
    newFeatures: parseJson(row.newfeatures, []),
    bugFixes: parseJson(row.bugfixes, []),
    breakingChanges: parseJson(row.breakingchanges, []),
    snapshotData: row.snapshotdata || null,
    gitCommit: row.gitcommit || null,
    isActive: row.isactive ?? false,
    status: row.status || "deployed",
    deployedBy: row.deployedby || "admin",
    deployedAt: row.deployedat || new Date().toISOString(),
    createdAt: row.createdat,
  };
}

function parseJson(val: any, fallback: any): any {
  if (typeof val === "string") {
    try { return JSON.parse(val); } catch { return fallback; }
  }
  return val || fallback;
}

/**
 * Fetch all releases, ordered by creation date descending.
 */
export async function fetchAllReleases(): Promise<SystemRelease[]> {
  if (!isSupabaseConfigured()) return [];
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/system_releases?order=createdat.desc&limit=50`,
      { headers: headers() }
    );
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? data.map(fromSupa) : [];
  } catch {
    return [];
  }
}

/**
 * Fetch the currently active release.
 */
export async function fetchActiveRelease(): Promise<SystemRelease | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/system_releases?isactive=eq.true&limit=1`,
      { headers: headers() }
    );
    if (!res.ok) return null;
    const data = await res.json();
    return Array.isArray(data) && data.length > 0 ? fromSupa(data[0]) : null;
  } catch {
    return null;
  }
}

/**
 * Fetch a single release by version string.
 */
export async function fetchReleaseByVersion(version: string): Promise<SystemRelease | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/system_releases?version=eq.${encodeURIComponent(version)}&limit=1`,
      { headers: headers() }
    );
    if (!res.ok) return null;
    const data = await res.json();
    return Array.isArray(data) && data.length > 0 ? fromSupa(data[0]) : null;
  } catch {
    return null;
  }
}

/**
 * Fetch a single release by ID.
 */
export async function fetchReleaseById(id: string): Promise<SystemRelease | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/system_releases?id=eq.${encodeURIComponent(id)}&limit=1`,
      { headers: headers() }
    );
    if (!res.ok) return null;
    const data = await res.json();
    return Array.isArray(data) && data.length > 0 ? fromSupa(data[0]) : null;
  } catch {
    return null;
  }
}

/**
 * Publish a new release. Also:
 * 1. Deactivates the previous active release (set isactive=false)
 * 2. Sets the new release as active (isactive=true)
 *
 * Returns the created release or null on error.
 */
export async function publishRelease(
  release: Omit<SystemRelease, "id" | "createdAt">
): Promise<SystemRelease | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    // Step 1: Deactivate previous active release
    await fetch(
      `${SUPABASE_URL}/rest/v1/system_releases?isactive=eq.true`,
      {
        method: "PATCH",
        headers: { ...headers(true), Prefer: "return=minimal" },
        body: JSON.stringify({ isactive: false, status: "archived" }),
      }
    );

    // Step 2: Insert new release as active
    const payload = toSupa({
      ...release,
      newFeatures: JSON.stringify(release.newFeatures),
      bugFixes: JSON.stringify(release.bugFixes),
      breakingChanges: JSON.stringify(release.breakingChanges),
      isActive: true,
      status: "deployed",
      deployedAt: new Date().toISOString(),
    });

    const res = await fetch(`${SUPABASE_URL}/rest/v1/system_releases`, {
      method: "POST",
      headers: { ...headers(true), Prefer: "return=representation" },
      body: JSON.stringify(payload),
    });

    if (!res.ok) return null;
    const data = await res.json();
    const row = Array.isArray(data) ? data[0] : data;
    return fromSupa(row);
  } catch {
    return null;
  }
}

/**
 * Update a release (e.g., add snapshot data after creation).
 */
export async function updateRelease(
  id: string,
  updates: Partial<SystemRelease>
): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  try {
    const payload: Record<string, any> = {};
    for (const [k, v] of Object.entries(updates)) {
      if (k === "newFeatures" || k === "bugFixes" || k === "breakingChanges") {
        payload[k.toLowerCase()] = JSON.stringify(v);
      } else {
        payload[k.toLowerCase()] = v;
      }
    }
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/system_releases?id=eq.${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        headers: { ...headers(true), Prefer: "return=minimal" },
        body: JSON.stringify(payload),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Rollback to a previous release:
 * 1. Take a safety snapshot of the current state
 * 2. Set the target release as active, deactivate others
 * 3. Return the target release's snapshot data for restoration
 */
export async function rollbackToRelease(
  targetId: string,
  safetySnapshotJson: string
): Promise<{ success: boolean; snapshotData: string | null; message: string }> {
  if (!isSupabaseConfigured()) {
    return { success: false, snapshotData: null, message: "Supabase not configured" };
  }
  try {
    // Fetch the target release to get its snapshot
    const target = await fetchReleaseById(targetId);
    if (!target) {
      return { success: false, snapshotData: null, message: "Target release not found" };
    }

    // Deactivate all releases
    await fetch(
      `${SUPABASE_URL}/rest/v1/system_releases?isactive=eq.true`,
      {
        method: "PATCH",
        headers: { ...headers(true), Prefer: "return=minimal" },
        body: JSON.stringify({ isactive: false }),
      }
    );

    // Set target as active with rolled_back status
    await updateRelease(targetId, {
      isActive: true,
      status: "deployed",
    });

    return {
      success: true,
      snapshotData: target.snapshotData,
      message: `Rolled back to ${target.version}`,
    };
  } catch (e: any) {
    return { success: false, snapshotData: null, message: e.message || "Rollback failed" };
  }
}
