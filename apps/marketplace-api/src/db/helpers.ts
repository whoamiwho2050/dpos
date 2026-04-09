import { Pool, QueryResultRow } from 'pg';

export async function dbGet<T extends QueryResultRow = any>(
  pool: Pool,
  sql: string,
  params: any[] = []
): Promise<T | null> {
  const result = await pool.query<T>(sql, params);
  return result.rows[0] || null;
}

export async function dbAll<T extends QueryResultRow = any>(
  pool: Pool,
  sql: string,
  params: any[] = []
): Promise<T[]> {
  const result = await pool.query<T>(sql, params);
  return result.rows;
}

export async function dbRun(
  pool: Pool,
  sql: string,
  params: any[] = []
): Promise<{ rowCount: number; lastId?: number }> {
  const result = await pool.query(sql, params);
  const lastId = result.rows?.[0]?.id;
  return { rowCount: result.rowCount ?? 0, lastId };
}
