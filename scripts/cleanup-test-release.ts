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

  // Delete the test v2.2.0 release
  const del = await client.query("DELETE FROM system_releases WHERE version = 'v2.2.0'");
  console.log(`Deleted ${del.rowCount} test release(s)`);

  // Ensure v2.1.0 is the active release
  await client.query("UPDATE system_releases SET isactive = false");
  await client.query("UPDATE system_releases SET isactive = true, status = 'deployed' WHERE version = 'v2.1.0'");

  // Verify final state
  const after = await client.query("SELECT version, isactive, status FROM system_releases ORDER BY createdat DESC");
  console.log("FINAL STATE:", JSON.stringify(after.rows, null, 2));

  // Also verify bookings table intact
  const bookings = await client.query("SELECT COUNT(*) as count FROM bookings");
  console.log(`Bookings table intact: ${bookings.rows[0].count} bookings`);

  await client.end();
}

main();
