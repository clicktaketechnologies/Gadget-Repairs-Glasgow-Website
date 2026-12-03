"use client";

import { useCallback, useEffect, useState, type ElementType } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Separator } from "@/components/ui/separator";
import { toast } from "sonner";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Copy,
  Database,
  Download,
  GitBranch,
  History,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Rocket,
  Tag,
  Trash2,
  User,
  X,
  Eye,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { isSupabaseConfigured } from "@/lib/supabase-client";
import {
  fetchActiveRelease,
  fetchAllReleases,
  publishRelease,
  rollbackToRelease,
  type SystemRelease,
} from "@/lib/supabase-releases";
import { createDataSnapshot, restoreDataSnapshot } from "@/lib/migration-manager";
import {
  APP_CONFIG,
  enterPreviewMode,
  exitPreviewMode,
  getPreviewVersion,
  isPreviewMode,
} from "@/lib/version-config";

/* -------------------------------------------------------------------------- */
/*  Types                                                                     */
/* -------------------------------------------------------------------------- */

type ReleaseType = SystemRelease["releaseType"];
type ReleaseStatus = SystemRelease["status"];
type ListField = "newFeatures" | "bugFixes" | "breakingChanges";

interface PublishForm {
  version: string;
  releaseTitle: string;
  releaseType: ReleaseType;
  newFeatures: string[];
  bugFixes: string[];
  breakingChanges: string[];
}

/* -------------------------------------------------------------------------- */
/*  Constants                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * The SQL required to create the `system_releases` table. Mirrors
 * `supabase-schema-releases.sql` so admins can copy it from the UI.
 */
const SCHEMA_SQL = `-- Supabase SQL: Create system_releases table for Version Control & Release Management
-- Run this in the Supabase SQL Editor:
--   https://supabase.com/dashboard/project/xovzzstcuonrrvklwlpy/sql/new

CREATE TABLE IF NOT EXISTS public.system_releases (
  id               TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
  version          TEXT UNIQUE NOT NULL,
  schemaversion    INTEGER DEFAULT 1,
  releasetitle     TEXT DEFAULT '',
  releasetype      TEXT DEFAULT 'patch',
  newfeatures      JSONB DEFAULT '[]'::jsonb,
  bugfixes         JSONB DEFAULT '[]'::jsonb,
  breakingchanges  JSONB DEFAULT '[]'::jsonb,
  snapshotdata     TEXT,
  gitcommit        TEXT,
  isactive         BOOLEAN DEFAULT FALSE,
  status           TEXT DEFAULT 'deployed',
  deployedby       TEXT DEFAULT 'admin',
  deployedat       TIMESTAMPTZ DEFAULT NOW(),
  createdat        TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.system_releases ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can read releases"
  ON public.system_releases FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "Anyone can insert releases"
  ON public.system_releases FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

CREATE POLICY "Anyone can update releases"
  ON public.system_releases FOR UPDATE
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Anyone can delete releases"
  ON public.system_releases FOR DELETE
  TO anon, authenticated
  USING (true);

CREATE INDEX IF NOT EXISTS idx_releases_active ON public.system_releases(isactive);
CREATE INDEX IF NOT EXISTS idx_releases_version ON public.system_releases(version);
CREATE INDEX IF NOT EXISTS idx_releases_createdat ON public.system_releases(createdat DESC);
`;

/* -------------------------------------------------------------------------- */
/*  Small presentational helpers                                              */
/* -------------------------------------------------------------------------- */

const TYPE_BADGE: Record<ReleaseType, { label: string; className: string }> = {
  major: { label: "Major", className: "bg-red-500 text-white border-transparent" },
  minor: { label: "Minor", className: "bg-blue-900 text-white border-transparent" },
  patch: { label: "Patch", className: "bg-green-600 text-white border-transparent" },
  hotfix: { label: "Hotfix", className: "bg-orange-500 text-white border-transparent" },
};

function VersionTypeBadge({ type }: { type: ReleaseType }) {
  const cfg = TYPE_BADGE[type] ?? TYPE_BADGE.patch;
  return <Badge className={cfg.className}>{cfg.label}</Badge>;
}

function ReleaseStatusBadge({
  status,
  isActive,
}: {
  status: ReleaseStatus;
  isActive: boolean;
}) {
  if (isActive && status === "deployed") {
    return <Badge className="bg-green-600 text-white border-transparent">Active</Badge>;
  }
  if (status === "rolled_back") {
    return <Badge className="bg-yellow-500 text-white border-transparent">Rolled Back</Badge>;
  }
  if (status === "archived") {
    return (
      <Badge className="bg-slate-200 text-slate-700 border-transparent">Archived</Badge>
    );
  }
  return <Badge variant="outline">Deployed</Badge>;
}

function SnapshotIndicator({ hasSnapshot }: { hasSnapshot: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium",
        hasSnapshot
          ? "border-green-200 bg-green-50 text-green-700"
          : "border-slate-200 bg-slate-50 text-slate-500",
      )}
    >
      <span
        className={cn(
          "h-1.5 w-1.5 rounded-full",
          hasSnapshot ? "bg-green-500" : "bg-slate-300",
        )}
      />
      {hasSnapshot ? "Snapshot stored" : "No snapshot"}
    </span>
  );
}

function Meta({ label, value, icon: Icon }: { label: string; value: string; icon: ElementType }) {
  return (
    <div className="rounded-md border border-slate-200 bg-white/70 p-2.5">
      <p className="flex items-center gap-1 text-[11px] font-medium uppercase tracking-wide text-slate-400">
        <Icon className="h-3 w-3" />
        {label}
      </p>
      <p className="mt-0.5 truncate text-sm font-medium text-slate-800" title={value}>
        {value}
      </p>
    </div>
  );
}

function ChangeList({
  title,
  items,
  icon: Icon,
  iconClass,
}: {
  title: string;
  items: string[];
  icon: ElementType;
  iconClass: string;
}) {
  if (items.length === 0) return null;
  return (
    <div>
      <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-400">
        {title}
      </p>
      <ul className="space-y-1">
        {items.map((item, i) => (
          <li key={i} className="flex items-start gap-2 text-sm text-slate-700">
            <Icon className={cn("mt-0.5 h-3.5 w-3.5 shrink-0", iconClass)} />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function formatDate(iso?: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function downloadJson(content: string, filename: string) {
  const blob = new Blob([content], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function ListEditor({
  label,
  items,
  icon: Icon,
  iconClass,
  placeholder,
  onChange,
  onAdd,
  onRemove,
  lockLast,
}: {
  label: string;
  items: string[];
  icon: ElementType;
  iconClass: string;
  placeholder: string;
  onChange: (index: number, value: string) => void;
  onAdd: () => void;
  onRemove: (index: number) => void;
  lockLast?: boolean;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <Label className="flex items-center gap-1.5 text-sm font-medium text-slate-700">
          <Icon className={cn("h-3.5 w-3.5", iconClass)} />
          {label}
        </Label>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={onAdd}
          className="h-7 gap-1 text-xs"
        >
          <Plus className="h-3.5 w-3.5" /> Add
        </Button>
      </div>
      {items.length === 0 ? (
        <p className="rounded-md border border-dashed border-slate-200 px-3 py-2 text-xs text-slate-400">
          No {label.toLowerCase()} yet. Click Add to create one.
        </p>
      ) : (
        <div className="space-y-2">
          {items.map((item, i) => (
            <div key={i} className="flex gap-2">
              <Input
                value={item}
                onChange={(e) => onChange(i, e.target.value)}
                placeholder={placeholder}
              />
              <Button
                type="button"
                size="icon"
                variant="ghost"
                onClick={() => onRemove(i)}
                disabled={lockLast && items.length === 1}
                className="shrink-0 text-slate-500 hover:text-red-600"
                aria-label={`Remove ${label} ${i + 1}`}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Main module                                                               */
/* -------------------------------------------------------------------------- */

export function VersionsModule() {
  const [releases, setReleases] = useState<SystemRelease[]>([]);
  const [activeRelease, setActiveRelease] = useState<SystemRelease | null>(null);
  const [loading, setLoading] = useState(true);
  const [publishOpen, setPublishOpen] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [snapshotting, setSnapshotting] = useState(false);
  const [rollbackTarget, setRollbackTarget] = useState<SystemRelease | null>(null);
  const [rollingBack, setRollingBack] = useState(false);
  const [inPreview, setInPreview] = useState(false);
  const [previewVersion, setPreviewVersion] = useState<string | null>(null);
  const [form, setForm] = useState<PublishForm>({
    version: "",
    releaseTitle: "",
    releaseType: "minor",
    newFeatures: [""],
    bugFixes: [""],
    breakingChanges: [],
  });

  const configured = isSupabaseConfigured();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [all, active] = await Promise.all([
        fetchAllReleases(),
        fetchActiveRelease(),
      ]);
      setReleases(all);
      setActiveRelease(active);
    } catch {
      setReleases([]);
      setActiveRelease(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setInPreview(isPreviewMode());
    setPreviewVersion(getPreviewVersion());
    void load();
  }, [load]);

  /* ----------------------------- form helpers ----------------------------- */

  function resetForm() {
    setForm({
      version: "",
      releaseTitle: "",
      releaseType: "minor",
      newFeatures: [""],
      bugFixes: [""],
      breakingChanges: [],
    });
  }

  function openPublish() {
    resetForm();
    setPublishOpen(true);
  }

  function updateListField(field: ListField, index: number, value: string) {
    setForm((f) => {
      const next = [...f[field]];
      next[index] = value;
      return { ...f, [field]: next };
    });
  }

  function addListField(field: ListField) {
    setForm((f) => ({ ...f, [field]: [...f[field], ""] }));
  }

  function removeListField(field: ListField, index: number) {
    setForm((f) => ({ ...f, [field]: f[field].filter((_, i) => i !== index) }));
  }

  /* ----------------------------- actions ---------------------------------- */

  async function handleManualSnapshot() {
    setSnapshotting(true);
    try {
      const snapshot = createDataSnapshot();
      const stamp = new Date().toISOString().replace(/[:.]/g, "-");
      downloadJson(snapshot, `grg-snapshot-${stamp}.json`);
      toast.success("Manual snapshot created", {
        description: "A full JSON backup of local data has been downloaded.",
      });
    } catch {
      toast.error("Failed to create snapshot");
    } finally {
      setSnapshotting(false);
    }
  }

  async function handlePublish() {
    const version = form.version.trim();
    const title = form.releaseTitle.trim();

    if (!version) {
      toast.error("Version is required", { description: "e.g. v2.2.0" });
      return;
    }
    if (!title) {
      toast.error("Release title is required");
      return;
    }

    setPublishing(true);
    try {
      const snapshot = createDataSnapshot();
      const created = await publishRelease({
        version,
        schemaVersion: APP_CONFIG.schemaVersion,
        releaseTitle: title,
        releaseType: form.releaseType,
        newFeatures: form.newFeatures.map((s) => s.trim()).filter(Boolean),
        bugFixes: form.bugFixes.map((s) => s.trim()).filter(Boolean),
        breakingChanges: form.breakingChanges.map((s) => s.trim()).filter(Boolean),
        snapshotData: snapshot,
        gitCommit: APP_CONFIG.gitCommit || null,
        isActive: true,
        status: "deployed",
        deployedBy: "admin",
        deployedAt: new Date().toISOString(),
      });

      if (created) {
        toast.success(`Published ${version}`, {
          description: "Release is now live and a snapshot has been stored.",
        });
        setPublishOpen(false);
        resetForm();
        await load();
      } else {
        toast.error("Failed to publish release", {
          description: "Check that the system_releases table exists in Supabase.",
        });
      }
    } catch {
      toast.error("Failed to publish release");
    } finally {
      setPublishing(false);
    }
  }

  function handlePreview(release: SystemRelease) {
    if (!release.snapshotData) {
      toast.error("No snapshot available", {
        description: "This release has no stored snapshot to preview.",
      });
      return;
    }
    enterPreviewMode(release.version, release.snapshotData);
    toast.success(`Entering preview mode for ${release.version}`, {
      description: "Reloading the app to render this snapshot...",
    });
    setTimeout(() => window.location.reload(), 600);
  }

  function handleDownloadSnapshot(release: SystemRelease) {
    if (!release.snapshotData) {
      toast.error("No snapshot stored for this release");
      return;
    }
    downloadJson(
      release.snapshotData,
      `grg-release-${release.version}-snapshot.json`,
    );
    toast.success("Snapshot downloaded", {
      description: `${release.version} snapshot saved as JSON.`,
    });
  }

  function handleExitPreview() {
    exitPreviewMode();
    toast.success("Exiting preview mode", {
      description: "Reloading the app to return to the live version...",
    });
    setTimeout(() => window.location.reload(), 500);
  }

  async function handleRollback() {
    const target = rollbackTarget;
    if (!target) return;
    if (!target.id) {
      toast.error("Release has no ID — cannot roll back");
      setRollbackTarget(null);
      return;
    }

    setRollingBack(true);
    try {
      // Capture a safety snapshot of the current state before restoring.
      const safetySnapshot = createDataSnapshot();
      const result = await rollbackToRelease(target.id, safetySnapshot);

      if (result.success) {
        if (result.snapshotData) {
          restoreDataSnapshot(result.snapshotData);
        }
        toast.success("Rollback complete", {
          description: result.message || `Restored ${target.version}.`,
        });
        setRollbackTarget(null);
        await load();
        setTimeout(() => window.location.reload(), 900);
      } else {
        toast.error("Rollback failed", { description: result.message });
      }
    } catch {
      toast.error("Rollback failed");
    } finally {
      setRollingBack(false);
    }
  }

  async function copySql() {
    try {
      await navigator.clipboard.writeText(SCHEMA_SQL);
      toast.success("SQL copied to clipboard", {
        description: "Paste it into the Supabase SQL editor and run.",
      });
    } catch {
      toast.error("Could not copy automatically", {
        description: "Select the SQL text and copy it manually.",
      });
    }
  }

  /* ----------------------------- render ----------------------------------- */

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-bold text-slate-900">
            <History className="h-5 w-5 text-blue-900" />
            Versions &amp; Releases
          </h2>
          <p className="text-sm text-slate-500">
            Track every release, capture data snapshots, preview past versions,
            and roll back safely.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void load()}
            disabled={loading}
            className="gap-1.5"
          >
            <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
            Refresh
          </Button>
          <Button
            size="sm"
            onClick={openPublish}
            disabled={!configured}
            className="gap-1.5 bg-orange-500 text-white hover:bg-orange-600"
          >
            <Rocket className="h-4 w-4" />
            Publish new version
          </Button>
        </div>
      </div>

      {/* Preview-mode banner */}
      {inPreview && (
        <Card className="border-yellow-300 bg-yellow-50">
          <CardContent className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2">
              <Eye className="mt-0.5 h-5 w-5 shrink-0 text-yellow-600" />
              <div className="text-sm text-yellow-900">
                <p className="font-semibold">
                  Preview mode — viewing {previewVersion || "an older version"}
                </p>
                <p className="text-xs text-yellow-800">
                  You are seeing the app as it was at this release. Exit to
                  return to the live version.
                </p>
              </div>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={handleExitPreview}
              className="gap-1.5 border-yellow-400 text-yellow-800 hover:bg-yellow-100"
            >
              <X className="h-4 w-4" />
              Exit preview
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Body */}
      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-44 w-full" />
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-56 w-full" />
        </div>
      ) : !configured ? (
        <Card className="border-slate-200">
          <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
            <div className="rounded-full bg-slate-100 p-3">
              <Database className="h-6 w-6 text-slate-400" />
            </div>
            <div>
              <p className="font-semibold text-slate-800">
                Supabase is not configured
              </p>
              <p className="mt-1 text-sm text-slate-500">
                Set <code className="rounded bg-slate-100 px-1">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>{" "}
                in your environment to enable version tracking, snapshots, and
                rollbacks.
              </p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Setup banner — table missing / no releases */}
          {releases.length === 0 && (
            <Card className="border-orange-200 bg-orange-50/40">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Database className="h-5 w-5 text-orange-600" />
                  Set up the releases table
                </CardTitle>
                <CardDescription>
                  No releases were found. Create the{" "}
                  <code className="rounded bg-slate-100 px-1">system_releases</code>{" "}
                  table in your Supabase project to start tracking versions.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <ol className="ml-4 list-decimal space-y-1 text-sm text-slate-700">
                  <li>
                    Open the Supabase dashboard and go to the{" "}
                    <strong>SQL Editor</strong>.
                  </li>
                  <li>
                    Paste the SQL below and click <strong>Run</strong>.
                  </li>
                  <li>
                    Click <strong>Refresh</strong> here — the initial release
                    will appear automatically.
                  </li>
                </ol>
                <div className="relative">
                  <pre className="max-h-64 overflow-auto rounded-md border border-slate-700 bg-slate-900 p-3 text-xs leading-relaxed text-slate-100 [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-600 [&::-webkit-scrollbar-track]:bg-transparent">
                    <code>{SCHEMA_SQL}</code>
                  </pre>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => void copySql()}
                    className="absolute right-2 top-2 gap-1.5"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Copy SQL
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Section 1 — Current Live Version hero */}
          {activeRelease ? (
            <Card className="border-blue-200 bg-gradient-to-br from-blue-50 to-white">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <div className="rounded-lg bg-blue-900 p-2 text-white">
                      <Rocket className="h-5 w-5" />
                    </div>
                    <div>
                      <CardTitle className="text-base text-blue-900">
                        Current live version
                      </CardTitle>
                      <CardDescription>
                        The release currently serving your site.
                      </CardDescription>
                    </div>
                  </div>
                  <Badge className="bg-green-600 text-white border-transparent">
                    Active
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <p className="font-mono text-3xl font-bold text-blue-900">
                    {activeRelease.version}
                  </p>
                  <p className="text-sm text-slate-600">
                    {activeRelease.releaseTitle || "Untitled release"}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <Meta
                    label="Schema"
                    value={`v${activeRelease.schemaVersion}`}
                    icon={GitBranch}
                  />
                  <Meta
                    label="Deployed"
                    value={formatDate(activeRelease.deployedAt)}
                    icon={Clock}
                  />
                  <Meta
                    label="Deployed by"
                    value={activeRelease.deployedBy || "—"}
                    icon={User}
                  />
                  <Meta
                    label="Type"
                    value={activeRelease.releaseType}
                    icon={Tag}
                  />
                </div>
                <SnapshotIndicator hasSnapshot={!!activeRelease.snapshotData} />
              </CardContent>
              <CardFooter className="flex flex-wrap gap-2 border-t bg-white/50">
                <Button
                  onClick={() => void handleManualSnapshot()}
                  disabled={snapshotting}
                  variant="outline"
                  className="gap-2"
                >
                  {snapshotting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Download className="h-4 w-4" />
                  )}
                  Create manual snapshot
                </Button>
                <Button
                  onClick={openPublish}
                  className="gap-2 bg-orange-500 text-white hover:bg-orange-600"
                >
                  <Rocket className="h-4 w-4" />
                  Publish new version
                </Button>
              </CardFooter>
            </Card>
          ) : (
            <Card className="border-dashed border-slate-300">
              <CardContent className="flex flex-col items-center gap-2 py-10 text-center">
                <div className="rounded-full bg-slate-100 p-3">
                  <Rocket className="h-6 w-6 text-slate-400" />
                </div>
                <p className="font-semibold text-slate-800">
                  No active release yet
                </p>
                <p className="max-w-md text-sm text-slate-500">
                  Once the <code className="rounded bg-slate-100 px-1">system_releases</code>{" "}
                  table exists, publish your first version to see it here.
                </p>
                <Button
                  onClick={openPublish}
                  className="mt-1 gap-2 bg-orange-500 text-white hover:bg-orange-600"
                >
                  <Rocket className="h-4 w-4" />
                  Publish new version
                </Button>
              </CardContent>
            </Card>
          )}

          {/* Section 3 — Version History Timeline */}
          {releases.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-blue-900" />
                <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
                  Release timeline
                </h3>
                <Badge variant="secondary" className="ml-1">
                  {releases.length}
                </Badge>
              </div>

              <div className="max-h-[36rem] space-y-3 overflow-y-auto pr-1 [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-300 [&::-webkit-scrollbar-track]:bg-transparent">
                {releases.map((release) => {
                  const isThisRollingBack =
                    rollingBack && rollbackTarget?.id === release.id;
                  return (
                    <Card
                      key={release.id ?? release.version}
                      className={cn(
                        "overflow-hidden",
                        release.isActive && "border-blue-300 ring-1 ring-blue-200",
                      )}
                    >
                      <CardHeader className="pb-3">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-lg font-bold text-blue-900">
                                {release.version}
                              </span>
                              <VersionTypeBadge type={release.releaseType} />
                              <ReleaseStatusBadge
                                status={release.status}
                                isActive={release.isActive}
                              />
                            </div>
                            <CardTitle className="text-base">
                              {release.releaseTitle || "Untitled release"}
                            </CardTitle>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                              <span className="flex items-center gap-1">
                                <GitBranch className="h-3 w-3" />
                                Schema v{release.schemaVersion}
                              </span>
                              <span className="flex items-center gap-1">
                                <Clock className="h-3 w-3" />
                                {formatDate(release.deployedAt)}
                              </span>
                              <span className="flex items-center gap-1">
                                <User className="h-3 w-3" />
                                {release.deployedBy || "—"}
                              </span>
                            </div>
                          </div>
                          <SnapshotIndicator
                            hasSnapshot={!!release.snapshotData}
                          />
                        </div>
                      </CardHeader>

                      {(release.newFeatures.length > 0 ||
                        release.bugFixes.length > 0 ||
                        release.breakingChanges.length > 0 ||
                        release.gitCommit) && (
                        <CardContent className="space-y-3 pt-0">
                          <ChangeList
                            title="New features"
                            items={release.newFeatures}
                            icon={Plus}
                            iconClass="text-green-600"
                          />
                          <ChangeList
                            title="Bug fixes"
                            items={release.bugFixes}
                            icon={CheckCircle2}
                            iconClass="text-blue-900"
                          />
                          <ChangeList
                            title="Breaking changes"
                            items={release.breakingChanges}
                            icon={AlertTriangle}
                            iconClass="text-red-600"
                          />
                          {release.gitCommit && (
                            <p className="font-mono text-xs text-slate-400">
                              commit: {release.gitCommit}
                            </p>
                          )}
                        </CardContent>
                      )}

                      <CardFooter className="flex flex-wrap gap-2 border-t bg-slate-50/50">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handlePreview(release)}
                          disabled={!release.snapshotData}
                          className="gap-1.5"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Preview
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleDownloadSnapshot(release)}
                          disabled={!release.snapshotData}
                          className="gap-1.5"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Download snapshot
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setRollbackTarget(release)}
                          disabled={release.isActive || isThisRollingBack}
                          className="gap-1.5 text-orange-700 hover:text-orange-800"
                        >
                          {isThisRollingBack ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <RotateCcw className="h-3.5 w-3.5" />
                          )}
                          Rollback
                        </Button>
                      </CardFooter>
                    </Card>
                  );
                })}
              </div>
            </section>
          )}
        </>
      )}

      {/* Section 2 — Publish New Version modal */}
      <Dialog
        open={publishOpen}
        onOpenChange={(o) => {
          setPublishOpen(o);
          if (!o && !publishing) resetForm();
        }}
      >
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Rocket className="h-5 w-5 text-orange-600" />
              Publish new version
            </DialogTitle>
            <DialogDescription>
              Capture the current state as a snapshot and publish a new release
              to the version timeline.
            </DialogDescription>
          </DialogHeader>

          <div className="max-h-[60vh] space-y-4 overflow-y-auto pr-1 [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-300 [&::-webkit-scrollbar-track]:bg-transparent">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="ver">Version</Label>
                <Input
                  id="ver"
                  value={form.version}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, version: e.target.value }))
                  }
                  placeholder="e.g. v2.2.0"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="type">Release type</Label>
                <Select
                  value={form.releaseType}
                  onValueChange={(v) =>
                    setForm((f) => ({ ...f, releaseType: v as ReleaseType }))
                  }
                >
                  <SelectTrigger id="type" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="major">Major</SelectItem>
                    <SelectItem value="minor">Minor</SelectItem>
                    <SelectItem value="patch">Patch</SelectItem>
                    <SelectItem value="hotfix">Hotfix</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="title">Release title</Label>
              <Input
                id="title"
                value={form.releaseTitle}
                onChange={(e) =>
                  setForm((f) => ({ ...f, releaseTitle: e.target.value }))
                }
                placeholder="e.g. Booking sync improvements"
              />
            </div>

            <Separator />

            <ListEditor
              label="New features"
              items={form.newFeatures}
              icon={Plus}
              iconClass="text-green-600"
              placeholder="Describe a new feature..."
              onChange={(i, v) => updateListField("newFeatures", i, v)}
              onAdd={() => addListField("newFeatures")}
              onRemove={(i) => removeListField("newFeatures", i)}
              lockLast
            />

            <ListEditor
              label="Bug fixes"
              items={form.bugFixes}
              icon={CheckCircle2}
              iconClass="text-blue-900"
              placeholder="Describe a bug fix..."
              onChange={(i, v) => updateListField("bugFixes", i, v)}
              onAdd={() => addListField("bugFixes")}
              onRemove={(i) => removeListField("bugFixes", i)}
              lockLast
            />

            <ListEditor
              label="Breaking changes"
              items={form.breakingChanges}
              icon={AlertTriangle}
              iconClass="text-red-600"
              placeholder="Describe a breaking change (optional)..."
              onChange={(i, v) => updateListField("breakingChanges", i, v)}
              onAdd={() => addListField("breakingChanges")}
              onRemove={(i) => removeListField("breakingChanges", i)}
            />
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setPublishOpen(false)}
              disabled={publishing}
            >
              Cancel
            </Button>
            <Button
              onClick={() => void handlePublish()}
              disabled={publishing}
              className="gap-2 bg-blue-900 hover:bg-blue-800"
            >
              {publishing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Rocket className="h-4 w-4" />
              )}
              Publish release
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Rollback confirmation */}
      <AlertDialog
        open={!!rollbackTarget}
        onOpenChange={(o) => {
          if (!o && !rollingBack) setRollbackTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <RotateCcw className="h-5 w-5 text-orange-600" />
              Roll back to {rollbackTarget?.version}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This will restore the data snapshot from{" "}
              <strong>{rollbackTarget?.version}</strong> and mark it as the
              active release. A safety snapshot of the current state is captured
              first so you can recover if needed.
              {rollbackTarget && !rollbackTarget.snapshotData
                ? " This release has no stored snapshot — only the active flag will change."
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={rollingBack}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                void handleRollback();
              }}
              disabled={rollingBack}
              className="gap-2 bg-orange-500 text-white hover:bg-orange-600"
            >
              {rollingBack ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RotateCcw className="h-4 w-4" />
              )}
              Confirm rollback
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
