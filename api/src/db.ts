import pg from "pg";

let pool: pg.Pool | undefined;

/** Lazy shared pool. Neon needs sslmode=require in DATABASE_URL (its default connection string has it). */
export function db(): pg.Pool {
  if (!pool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    pool = new pg.Pool({ connectionString: url, max: 5 });
  }
  return pool;
}
