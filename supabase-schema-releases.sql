-- Supabase SQL: Create system_releases table for Version Control & Release Management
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

-- Enable Row Level Security
ALTER TABLE public.system_releases ENABLE ROW LEVEL SECURITY;

-- Allow anonymous read (admin panel needs to fetch releases)
CREATE POLICY "Anyone can read releases"
  ON public.system_releases FOR SELECT
  TO anon, authenticated
  USING (true);

-- Allow anonymous insert (admin publishes new releases)
CREATE POLICY "Anyone can insert releases"
  ON public.system_releases FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

-- Allow anonymous update (admin activates/deactivates/rolls back)
CREATE POLICY "Anyone can update releases"
  ON public.system_releases FOR UPDATE
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

-- Allow anonymous delete (admin can archive releases)
CREATE POLICY "Anyone can delete releases"
  ON public.system_releases FOR DELETE
  TO anon, authenticated
  USING (true);

-- Index for fast active-release lookups
CREATE INDEX IF NOT EXISTS idx_releases_active ON public.system_releases(isactive);
CREATE INDEX IF NOT EXISTS idx_releases_version ON public.system_releases(version);
CREATE INDEX IF NOT EXISTS idx_releases_createdat ON public.system_releases(createdat DESC);

-- Insert the initial v2.1.0 release if it doesn't exist
INSERT INTO public.system_releases (
  version, schemaversion, releasetitle, releasetype,
  newfeatures, bugfixes, breakingchanges,
  isactive, status, deployedby, deployedat
) VALUES (
  'v2.1.0',
  3,
  'Version Control & Release Management System',
  'minor',
  '[
    "Version Control & Release Management system",
    "Safe data migration engine with zero data loss",
    "Automated pre-update snapshots",
    "Time-travel preview mode for old versions",
    "Smart frontend cache sync with What''s New modal",
    "Versions & Releases admin page with timeline"
  ]'::jsonb,
  '[
    "Fixed cross-device booking sync (Supabase integration)",
    "Removed all demo/dummy data from admin panel",
    "Fixed Overview module showing zeros on fresh devices",
    "Fixed booking storage losing data across devices"
  ]'::jsonb,
  '[]'::jsonb,
  true,
  'deployed',
  'admin@gadgetrepairsglasgow.co.uk',
  NOW()
) ON CONFLICT (version) DO NOTHING;
