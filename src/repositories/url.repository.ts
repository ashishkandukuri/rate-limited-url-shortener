import { pool } from '../config/database.js';
import type { UrlRecord } from '../types/url.js';
import { encodeBase62 } from '../utils/base62.js';

export async function createUrlRecord(originalUrl: string): Promise<UrlRecord> {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Step 1: Get the next PostgreSQL identity ID.
    const idResult = await client.query<{ id: string }>(`
            SELECT nextval(
                pg_get_serial_sequence(
                    'public.urls',
                    'id'
                )::regclass
            )::text AS id
        `);

    const id = idResult.rows[0]?.id;

    if (!id) {
      throw new Error('Unable to generate URL ID');
    }

    // Step 2: Convert the ID into Base62.
    const shortCode = encodeBase62(BigInt(id));

    // Step 3: Insert the URL using the generated ID.
    const insertQuery = `
            INSERT INTO urls (
                id,
                short_code,
                original_url
            )
            OVERRIDING SYSTEM VALUE
            VALUES ($1, $2, $3)
            RETURNING
                id::text AS id,
                short_code AS "shortCode",
                original_url AS "originalUrl",
                created_at AS "createdAt",
                expires_at AS "expiresAt",
                is_active AS "isActive"
        `;

    const result = await client.query<UrlRecord>(insertQuery, [
      id,
      shortCode,
      originalUrl,
    ]);

    const record = result.rows[0];

    if (!record) {
      throw new Error('Failed to create URL record');
    }

    // Step 4: Commit the transaction.
    await client.query('COMMIT');

    return record;
  } catch (error) {
    await client.query('ROLLBACK');

    throw error;
  } finally {
    // Always release the connection.
    client.release();
  }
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
