import { Client } from "pg";

async function main() {
  const client = new Client({
    host: "aws-0-eu-west-1.pooler.supabase.com",
    port: 5432,
    database: "postgres",
    user: "postgres.xovzzstcuonrrvklwlpy",
    password: "Rg9SOEqLD68wm0gQ",
    ssl: { rejectUnauthorized: false },
  });
  await client.connect();

  // Check all rows
  const all = await client.query("SELECT id, version, isactive, status, deployedby, createdat FROM system_releases ORDER BY createdat DESC");
  console.log("ALL ROWS:", JSON.stringify(all.rows, null, 2));

  // Deactivate all, then activate v2.1.0
  await client.query("UPDATE system_releases SET isactive = false");
  await client.query("UPDATE system_releases SET isactive = true, status = 'deployed' WHERE version = 'v2.1.0'");

  const after = await client.query("SELECT version, isactive, status FROM system_releases ORDER BY createdat DESC");
  console.log("AFTER FIX:", JSON.stringify(after.rows, null, 2));

  await client.end();
}

main();
