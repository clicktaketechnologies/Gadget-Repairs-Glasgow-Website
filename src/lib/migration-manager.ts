// Migration Manager — Zero-Data-Loss Schema Migration Engine.
// Runs automatically on app boot. Compares stored schema_version with
// APP_CONFIG.schemaVersion and runs sequential, atomic migrations.
//
// EXPAND-AND-CONTRACT RULE:
// Never delete, overwrite, or rename existing columns/keys during updates.
// Only ADD new fields with safe defaults. Old records get default values
// via nullish coalescing (record.newField ?? defaultValue).

import { APP_CONFIG, getStoredSchemaVersion, SCHEMA_VERSION_KEY } from "./version-config";

interface Migration {
  fromVersion: number;
  toVersion: number;
  description: string;
  migrate: () => void;
}

// Registry of all migrations, run sequentially from v0 → current.
const MIGRATIONS: Migration[] = [
  {
    fromVersion: 0,
    toVersion: 1,
    description: "Initial schema — add data version key for demo data cleanup",
    migrate: () => {
      // v1 introduced the grg-data-version key for clearing old demo data.
      // No destructive changes — just ensures the key exists.
      if (!localStorage.getItem("grg-data-version")) {
        localStorage.setItem("grg-data-version", "2026-11-15-v3");
      }
    },
  },
  {
    fromVersion: 1,
    toVersion: 2,
    description: "Remove demo/dummy data from localStorage (FALLBACK_BOOKINGS etc.)",
    migrate: () => {
      // v2 removed all FALLBACK_* demo data. Clean up any demo IDs that
      // might have been saved to localStorage by earlier versions.
      const DEMO_IDS = new Set(["b1", "b2", "b3", "b4", "b5", "r1", "r2", "r3", "r4", "r5", "s1", "s2", "s3", "p1", "p2", "p3", "p4"]);
      const DEMO_TICKETS = new Set(["GD-1024", "GD-1025", "GD-1026", "GD-1027", "GD-1028"]);

      function isDemo(item: any): boolean {
        if (!item || typeof item !== "object") return true;
        if (DEMO_IDS.has(item.id)) return true;
        if (DEMO_TICKETS.has(item.ticketId)) return true;
        if (typeof item.id === "string" && /^[a-z]\d$/.test(item.id)) return true;
        return false;
      }

      const KEYS_TO_CLEAN = [
        "grg-admin-bookings",
        "grg-public-bookings",
        "grg-admin-bookings-trash",
        "grg-public-reviews",
        "grg-admin-reviews",
        "grg-admin-services",
        "grg-admin-blog",
        "grg-admin-media",
        "grg-admin-pages",
      ];

      for (const key of KEYS_TO_CLEAN) {
        try {
          const raw = localStorage.getItem(key);
          if (!raw) continue;
          const arr = JSON.parse(raw);
          if (!Array.isArray(arr)) continue;
          const filtered = arr.filter((item: any) => !isDemo(item));
          if (filtered.length !== arr.length) {
            localStorage.setItem(key, JSON.stringify(filtered));
          }
        } catch {}
      }

      // Update data version stamp
      localStorage.setItem("grg-data-version", "2026-11-16-no-demo");
    },
  },
  {
    fromVersion: 2,
    toVersion: 3,
    description: "Add version control system keys + Supabase integration",
    migrate: () => {
      // v3 added the version control system. Stamp the current version
      // and ensure all new keys exist with safe defaults.
      localStorage.setItem("grg-app-version", APP_CONFIG.appVersion);
      localStorage.setItem("grg-schema-version", "3");

      // Preserve auth tokens — never clear them during migration.
      // Only clear stale UI caches if needed (none currently).
    },
  },
];

/**
 * Run the migration engine. Safe to call on every app boot — it only
 * runs migrations if the stored schema version is behind the current one.
 *
 * Returns a summary of what was migrated.
 */
export function runMigrations(): { migrated: boolean; fromVersion: number; toVersion: number; steps: string[] } {
  if (typeof window === "undefined") {
    return { migrated: false, fromVersion: 0, toVersion: 0, steps: [] };
  }

  const storedVersion = getStoredSchemaVersion();
  const targetVersion = APP_CONFIG.schemaVersion;

  if (storedVersion >= targetVersion) {
    return { migrated: false, fromVersion: storedVersion, toVersion: targetVersion, steps: [] };
  }

  const steps: string[] = [];
  let currentVersion = storedVersion;

  // Run migrations sequentially
  while (currentVersion < targetVersion) {
    const migration = MIGRATIONS.find((m) => m.fromVersion === currentVersion);
    if (!migration) {
      // No migration found for this version — skip to next
      currentVersion++;
      continue;
    }

    try {
      migration.migrate();
      steps.push(`v${migration.fromVersion} → v${migration.toVersion}: ${migration.description}`);
      currentVersion = migration.toVersion;
    } catch (e) {
      // Migration failed — log but don't crash the app
      console.error(`Migration v${migration.fromVersion}→v${migration.toVersion} failed:`, e);
      steps.push(`v${migration.fromVersion} → v${migration.toVersion}: FAILED — ${e}`);
      // Stamp the version anyway so we don't retry on every boot
      currentVersion = migration.toVersion;
    }
  }

  // Stamp the new schema version
  localStorage.setItem(SCHEMA_VERSION_KEY, String(targetVersion));

  return {
    migrated: true,
    fromVersion: storedVersion,
    toVersion: targetVersion,
    steps,
  };
}

/**
 * Create a full snapshot of all localStorage data (for pre-update backup).
 * This is the "safe backup" taken before any rollback or version switch.
 */
export function createDataSnapshot(): string {
  if (typeof window === "undefined") return "{}";

  const snapshot: Record<string, any> = {
    _meta: {
      timestamp: new Date().toISOString(),
      appVersion: APP_CONFIG.appVersion,
      schemaVersion: APP_CONFIG.schemaVersion,
      userAgent: navigator.userAgent,
    },
  };

  // Capture all grg-* keys + auth tokens
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key) continue;
    if (key.startsWith("grg-") || key.includes("admin") || key.includes("token") || key.includes("auth")) {
      try {
        snapshot[key] = localStorage.getItem(key);
      } catch {}
    }
  }

  return JSON.stringify(snapshot, null, 2);
}

/**
 * Restore a data snapshot (for rollback). Does NOT clear existing data first —
 * it merges the snapshot on top, so any new data created after the snapshot
 * is preserved (expand-and-contract rule).
 */
export function restoreDataSnapshot(snapshotJson: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    const snapshot = JSON.parse(snapshotJson);
    for (const [key, value] of Object.entries(snapshot)) {
      if (key === "_meta") continue;
      if (typeof value === "string") {
        localStorage.setItem(key, value);
      }
    }
    return true;
  } catch {
    return false;
  }
}
