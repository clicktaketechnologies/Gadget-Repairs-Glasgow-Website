// Create the system_releases table in Supabase PostgreSQL via the session pooler.
import { Client } from "pg";

const SQL = `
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

DROP POLICY IF EXISTS "Anyone can read releases" ON public.system_releases;
CREATE POLICY "Anyone can read releases"
  ON public.system_releases FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Anyone can insert releases" ON public.system_releases;
CREATE POLICY "Anyone can insert releases"
  ON public.system_releases FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "Anyone can update releases" ON public.system_releases;
CREATE POLICY "Anyone can update releases"
  ON public.system_releases FOR UPDATE
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Anyone can delete releases" ON public.system_releases;
CREATE POLICY "Anyone can delete releases"
  ON public.system_releases FOR DELETE
  TO anon, authenticated
  USING (true);

CREATE INDEX IF NOT EXISTS idx_releases_active ON public.system_releases(isactive);
CREATE INDEX IF NOT EXISTS idx_releases_version ON public.system_releases(version);
CREATE INDEX IF NOT EXISTS idx_releases_createdat ON public.system_releases(createdat DESC);

-- Seed the initial v2.1.0 release
INSERT INTO public.system_releases (
  version, schemaversion, releasetitle, releasetype,
  newfeatures, bugfixes, breakingchanges,
  isactive, status, deployedby, deployedat
) VALUES (
  'v2.1.0',
  3,
  'Version Control & Release Management System',
  'minor',
  '["Version Control & Release Management system","Safe data migration engine with zero data loss","Automated pre-update snapshots","Time-travel preview mode for old versions","Smart frontend cache sync with What''s New modal","Versions & Releases admin page with timeline"]'::jsonb,
  '["Fixed cross-device booking sync (Supabase integration)","Removed all demo/dummy data from admin panel","Fixed Overview module showing zeros on fresh devices","Fixed booking storage losing data across devices"]'::jsonb,
  '[]'::jsonb,
  true,
  'deployed',
  'admin@gadgetrepairsglasgow.co.uk',
  NOW()
) ON CONFLICT (version) DO NOTHING;
`;

async function main() {
  const client = new Client({
    host: "aws-0-eu-west-1.pooler.supabase.com",
    port: 5432,
    database: "postgres",
    user: "postgres.xovzzstcuonrrvklwlpy",
    password: "Rg9SOEqLD68wm0gQ",
    ssl: { rejectUnauthorized: false },
  });

  try {
    console.log("Connecting to Supabase (pooler)...");
    await client.connect();
    console.log("Connected. Running DDL...");
    await client.query(SQL);
    console.log("system_releases table created + policies + seed inserted.");

    // Verify
    const res = await client.query("SELECT version, isactive, status FROM system_releases ORDER BY createdat DESC LIMIT 5");
    console.log("Releases in table:", JSON.stringify(res.rows, null, 2));
  } catch (e: any) {
    console.error("FAILED:", e.message);
    process.exit(1);
  } finally {
    await client.end();
  }
}

main();
