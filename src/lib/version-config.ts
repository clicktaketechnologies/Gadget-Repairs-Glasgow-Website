// Central version configuration for Gadget Repairs Glasgow.
// This is the single source of truth for the current app version, schema version,
// and feature flags. Update this file when releasing a new version.

export const APP_CONFIG = {
  appVersion: "v2.1.0",
  schemaVersion: 3,
  releaseTitle: "Version Control & Release Management System",
  releaseType: "minor" as "major" | "minor" | "patch" | "hotfix",
  gitCommit: "",
  newFeatures: [
    "Version Control & Release Management system",
    "Safe data migration engine with zero data loss",
    "Automated pre-update snapshots",
    "Time-travel preview mode for old versions",
    "Smart frontend cache sync with What's New modal",
    "Versions & Releases admin page with timeline",
  ],
  bugFixes: [
    "Fixed cross-device booking sync (Supabase integration)",
    "Removed all demo/dummy data from admin panel",
    "Fixed Overview module showing zeros on fresh devices",
    "Fixed booking storage losing data across devices",
  ],
  breakingChanges: [] as string[],
} as const;

export const VERSION_KEY = "grg-app-version";
export const SCHEMA_VERSION_KEY = "grg-schema-version";
export const PREVIEW_VERSION_KEY = "grg-preview-version";
export const PREVIEW_SNAPSHOT_KEY = "grg-preview-snapshot";

/**
 * Get the stored app version from localStorage.
 */
export function getStoredVersion(): string {
  if (typeof window === "undefined") return "";
  return localStorage.getItem(VERSION_KEY) || "";
}

/**
 * Get the stored schema version from localStorage.
 */
export function getStoredSchemaVersion(): number {
  if (typeof window === "undefined") return 0;
  const v = localStorage.getItem(SCHEMA_VERSION_KEY);
  return v ? parseInt(v, 10) : 0;
}

/**
 * Check if the app version has changed since the last visit.
 */
export function hasVersionChanged(): boolean {
  return getStoredVersion() !== APP_CONFIG.appVersion;
}

/**
 * Check if we're in preview mode (viewing an old version snapshot).
 */
export function isPreviewMode(): boolean {
  if (typeof window === "undefined") return false;
  return !!localStorage.getItem(PREVIEW_VERSION_KEY);
}

/**
 * Get the preview version string (or null if not in preview mode).
 */
export function getPreviewVersion(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(PREVIEW_VERSION_KEY);
}

/**
 * Enter preview mode for a specific version.
 */
export function enterPreviewMode(version: string, snapshot: string) {
  localStorage.setItem(PREVIEW_VERSION_KEY, version);
  localStorage.setItem(PREVIEW_SNAPSHOT_KEY, snapshot);
}

/**
 * Exit preview mode and return to live version.
 */
export function exitPreviewMode() {
  localStorage.removeItem(PREVIEW_VERSION_KEY);
  localStorage.removeItem(PREVIEW_SNAPSHOT_KEY);
}

/**
 * Stamp the current version + schema version into localStorage.
 */
export function stampVersion() {
  localStorage.setItem(VERSION_KEY, APP_CONFIG.appVersion);
  localStorage.setItem(SCHEMA_VERSION_KEY, String(APP_CONFIG.schemaVersion));
}
