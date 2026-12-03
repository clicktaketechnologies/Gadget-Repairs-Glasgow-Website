"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  APP_CONFIG,
  hasVersionChanged,
  stampVersion,
  isPreviewMode,
  getPreviewVersion,
  exitPreviewMode,
} from "@/lib/version-config";
import { runMigrations } from "@/lib/migration-manager";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Sparkles, CheckCircle2, AlertTriangle, ArrowLeft, X } from "lucide-react";

/**
 * VersionSync component — runs on app boot.
 *
 * 1. Runs the migration engine (zero-data-loss schema migrations)
 * 2. Checks if the app version has changed since last visit
 * 3. If changed: clears stale UI caches (preserves auth tokens),
 *    shows a "What's New" modal with features and bug fixes,
 *    then stamps the new version.
 * 4. Shows a preview-mode banner if the admin is previewing an old version.
 */
export function VersionSync() {
  const [showWhatsNew, setShowWhatsNew] = useState(false);
  const [showPreviewBanner, setShowPreviewBanner] = useState(false);
  const [previewVersion, setPreviewVersion] = useState<string | null>(null);

  // Only clear UI-level caches, never auth tokens or data
  const clearStaleCaches = () => {
    const PRESERVE_PATTERNS = ["grg-admin-auth", "grg-admin-token", "adminToken", "adminEmail", "grg-app-version", "grg-schema-version", "grg-preview", "grg-public-bookings", "grg-admin-bookings"];
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (!key) continue;
      if (PRESERVE_PATTERNS.some((p) => key.includes(p))) continue;
      if (key.startsWith("grg-ui-cache-")) localStorage.removeItem(key);
    }
  };

  const handleReload = () => {
    setShowWhatsNew(false);
    Promise.resolve().then(() => window.location.reload());
  };

  const handleExitPreview = () => {
    exitPreviewMode();
    Promise.resolve().then(() => window.location.reload());
  };

  useEffect(() => {
    // Step 1: Run migrations
    const result = runMigrations();
    if (result.migrated && result.steps.length > 0) {
      console.info(
        `[VersionSync] Migrated schema v${result.fromVersion} → v${result.toVersion}`,
        result.steps
      );
    }

    // Step 2: Check if preview mode is active
    if (isPreviewMode()) {
      const pv = getPreviewVersion();
      Promise.resolve().then(() => {
        setPreviewVersion(pv);
        setShowPreviewBanner(true);
      });
    }

    // Step 3: Check for version change
    if (hasVersionChanged()) {
      // Clear stale UI caches but preserve auth tokens + admin data
      clearStaleCaches();

      // Show What's New modal after a short delay (let the page render first)
      setTimeout(() => setShowWhatsNew(true), 1500);
    }

    // Step 4: Stamp the current version
    stampVersion();
  }, []);

  return (
    <>
      {/* Preview Mode Banner */}
      {showPreviewBanner && previewVersion && (
        <div className="sticky top-0 z-[200] bg-amber-500 text-white px-4 py-2 flex items-center justify-between gap-3 shadow-lg">
          <div className="flex items-center gap-2 text-sm font-medium">
            <AlertTriangle className="size-4 shrink-0" />
            <span>
              Previewing Version <strong className="font-mono">{previewVersion}</strong> (Read-Only Snapshot Mode)
            </span>
          </div>
          <Button
            size="sm"
            variant="secondary"
            onClick={handleExitPreview}
            className="gap-1.5 shrink-0"
          >
            <ArrowLeft className="size-3.5" />
            Exit to Live Version
          </Button>
        </div>
      )}

      {/* What's New Modal */}
      <Dialog open={showWhatsNew} onOpenChange={setShowWhatsNew}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <div className="flex items-center gap-2 mb-1">
              <div className="size-10 rounded-lg bg-blue-600 text-white flex items-center justify-center">
                <Sparkles className="size-5" />
              </div>
              <div>
                <DialogTitle className="text-lg">
                  New Update Available
                </DialogTitle>
                <DialogDescription>
                  Version <span className="font-mono font-semibold text-blue-700">{APP_CONFIG.appVersion}</span> is now live
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="space-y-4 max-h-[50vh] overflow-y-auto">
            {/* New Features */}
            {APP_CONFIG.newFeatures.length > 0 && (
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <Badge className="bg-green-100 text-green-700 border-green-200">
                    New Features
                  </Badge>
                  <span className="text-xs text-slate-500">{APP_CONFIG.newFeatures.length}</span>
                </div>
                <ul className="space-y-1.5">
                  {APP_CONFIG.newFeatures.map((feature, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm text-slate-700">
                      <span className="text-green-600 font-bold mt-0.5">+</span>
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Bug Fixes */}
            {APP_CONFIG.bugFixes.length > 0 && (
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <Badge className="bg-blue-100 text-blue-700 border-blue-200">
                    Bug Fixes
                  </Badge>
                  <span className="text-xs text-slate-500">{APP_CONFIG.bugFixes.length}</span>
                </div>
                <ul className="space-y-1.5">
                  {APP_CONFIG.bugFixes.map((fix, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm text-slate-700">
                      <CheckCircle2 className="size-3.5 text-blue-600 mt-0.5 shrink-0" />
                      <span>{fix}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Breaking Changes */}
            {APP_CONFIG.breakingChanges.length > 0 && (
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <Badge className="bg-red-100 text-red-700 border-red-200">
                    Breaking Changes
                  </Badge>
                </div>
                <ul className="space-y-1.5">
                  {APP_CONFIG.breakingChanges.map((change, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm text-red-700">
                      <AlertTriangle className="size-3.5 text-red-600 mt-0.5 shrink-0" />
                      <span>{change}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setShowWhatsNew(false)}>
              <X className="size-4" />
              Dismiss
            </Button>
            <Button onClick={handleReload} className="bg-blue-600 hover:bg-blue-700 gap-2">
              Reload to Update
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
