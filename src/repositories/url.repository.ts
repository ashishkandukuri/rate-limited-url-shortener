import { pool } from '../config/database.js';

import type { UrlRecord } from '../types/url.js';

export async function createUrlRecord(
  shortCode: string,
  originalUrl: string
): Promise<UrlRecord> {
  const query = `
        INSERT INTO urls (
            short_code,
            original_url
        )
        VALUES ($1, $2)
        RETURNING
            id::text AS id,
            short_code AS "shortCode",
            original_url AS "originalUrl",
            created_at AS "createdAt",
            expires_at AS "expiresAt",
            is_active AS "isActive"
    `;

  const result = await pool.query<UrlRecord>(query, [shortCode, originalUrl]);

  const record = result.rows[0];

  if (!record) {
    throw new Error('Failed to create URL record');
  }

  return record;
}

export async function findUrlByCode(
  shortCode: string
): Promise<UrlRecord | null> {
  const query = `
        SELECT
            id::text AS id,
            short_code AS "shortCode",
            original_url AS "originalUrl",
            created_at AS "createdAt",
            expires_at AS "expiresAt",
            is_active AS "isActive"
        FROM urls
        WHERE short_code = $1
        LIMIT 1
    `;

  const result = await pool.query<UrlRecord>(query, [shortCode]);

  return result.rows[0] ?? null;
}
