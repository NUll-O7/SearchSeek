import pg from "pg";
import { config } from "./config.js";

let pool: pg.Pool | null = null;

/** Singleton PG pool — one per process; services are independently deployable. */
export function getDbPool(): pg.Pool {
  if (!pool) {
    pool = new pg.Pool({
      connectionString: config.databaseUrl,
      max: 10,
    });
  }
  return pool;
}

export async function closeDbPool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}
