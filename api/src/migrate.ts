import { readdir, readFile } from "node:fs/promises";
import { db } from "./db.js";

const dir = new URL("../migrations/", import.meta.url);
const pool = db();

await pool.query("create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())");
const done = new Set((await pool.query<{ name: string }>("select name from schema_migrations")).rows.map((r) => r.name));

for (const file of (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort()) {
  if (done.has(file)) continue;
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query(await readFile(new URL(file, dir), "utf8"));
    await client.query("insert into schema_migrations (name) values ($1)", [file]);
    await client.query("commit");
    console.log(`applied ${file}`);
  } catch (e) {
    await client.query("rollback");
    throw e;
  } finally {
    client.release();
  }
}
await pool.end();
