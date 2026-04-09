import { Pool } from 'pg';
import { dbAll, dbRun } from '../db/helpers';

export type AuditActorType = 'consumer' | 'vendor' | 'staff' | 'admin' | 'system';

export interface AuditLogFilters {
  actorType?: AuditActorType;
  actorId?: number;
  action?: string;
  resourceType?: string;
  resourceId?: number;
  limit?: number;
  offset?: number;
}

/**
 * Fire-and-forget audit log insertion.
 * Never throws — errors are silently caught.
 */
export async function log(
  pool: Pool,
  actorType: AuditActorType,
  actorId: number | null,
  action: string,
  resourceType: string | null,
  resourceId: number | null,
  metadata: Record<string, any> = {},
  ip?: string,
  deviceFingerprint?: string
): Promise<void> {
  try {
    await dbRun(
      pool,
      `INSERT INTO audit_log
         (actor_type, actor_id, action, resource_type, resource_id, metadata, ip, device_fingerprint)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        actorType,
        actorId ?? null,
        action,
        resourceType ?? null,
        resourceId ?? null,
        JSON.stringify(metadata),
        ip ?? null,
        deviceFingerprint ?? null,
      ]
    );
  } catch {
    // fire-and-forget — never throw
  }
}

export async function getAuditLog(
  pool: Pool,
  filters: AuditLogFilters = {}
): Promise<{ entries: any[]; total: number }> {
  const {
    actorType,
    actorId,
    action,
    resourceType,
    resourceId,
    limit = 50,
    offset = 0,
  } = filters;

  const conditions: string[] = [];
  const params: any[] = [];
  let idx = 1;

  if (actorType) { conditions.push(`actor_type = $${idx++}`); params.push(actorType); }
  if (actorId != null) { conditions.push(`actor_id = $${idx++}`); params.push(actorId); }
  if (action) { conditions.push(`action = $${idx++}`); params.push(action); }
  if (resourceType) { conditions.push(`resource_type = $${idx++}`); params.push(resourceType); }
  if (resourceId != null) { conditions.push(`resource_id = $${idx++}`); params.push(resourceId); }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const [entries, countRows] = await Promise.all([
    dbAll(
      pool,
      `SELECT * FROM audit_log ${where} ORDER BY created_at DESC LIMIT $${idx++} OFFSET $${idx++}`,
      [...params, limit, offset]
    ),
    dbAll(
      pool,
      `SELECT COUNT(*) as total FROM audit_log ${where}`,
      params
    ),
  ]);

  return {
    entries,
    total: parseInt(countRows[0]?.total || '0', 10),
  };
}
