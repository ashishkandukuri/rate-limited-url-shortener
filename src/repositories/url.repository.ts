import { pool } from '../config/database.js';
import type { UrlRecord } from '../types/url.js';
import { encodeBase62 } from '../utils/base62.js';

export async function createUrlRecord(
  originalUrl: string,
  userId: string | null = null
): Promise<UrlRecord> {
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

    // Step 2: Convert the ID into a Base62 short code.
    const shortCode = encodeBase62(BigInt(id));

    // Step 3: Insert URL with its owner.
    const insertQuery = `
      INSERT INTO urls (
        id,
        short_code,
        original_url,
        user_id
      )
      OVERRIDING SYSTEM VALUE
      VALUES ($1, $2, $3, $4)
      RETURNING
        id::text AS id,
        short_code AS "shortCode",
        original_url AS "originalUrl",
        created_at AS "createdAt",
        expires_at AS "expiresAt",
        is_active AS "isActive",
        user_id::text AS "userId"
    `;

    const result = await client.query<UrlRecord>(insertQuery, [
      id,
      shortCode,
      originalUrl,
      userId,
    ]);

    const record = result.rows[0];

    if (!record) {
      throw new Error('Failed to create URL record');
    }

    await client.query('COMMIT');

    return record;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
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
      is_active AS "isActive",
      user_id::text AS "userId"
    FROM urls
    WHERE short_code = $1
    LIMIT 1
  `;

  const result = await pool.query<UrlRecord>(query, [shortCode]);

  return result.rows[0] ?? null;
}

export async function findUrlsByUser(userId: string): Promise<UrlRecord[]> {
  const query = `
    SELECT
      id::text AS id,
      short_code AS "shortCode",
      original_url AS "originalUrl",
      created_at AS "createdAt",
      expires_at AS "expiresAt",
      is_active AS "isActive",
      user_id::text AS "userId"
    FROM urls
    WHERE user_id = $1
    ORDER BY created_at DESC
  `;

  const result = await pool.query<UrlRecord>(query, [userId]);

  return result.rows;
}

export async function updateOwnedUrl(
  shortCode: string,
  userId: string,
  update: {
    originalUrl?: string;
    expiresAt?: Date | null;
  }
): Promise<UrlRecord | null> {
  const updateOriginal = update.originalUrl !== undefined;
  const updateExpiry = update.expiresAt !== undefined;

  const query = `
    UPDATE urls
    SET
      original_url = CASE
        WHEN $3::boolean THEN $4::text
        ELSE original_url
      END,
      expires_at = CASE
        WHEN $5::boolean THEN $6::timestamptz
        ELSE expires_at
      END
    WHERE short_code = $1
      AND user_id = $2
    RETURNING
      id::text AS id,
      short_code AS "shortCode",
      original_url AS "originalUrl",
      created_at AS "createdAt",
      expires_at AS "expiresAt",
      is_active AS "isActive",
      user_id::text AS "userId"
  `;

  const result = await pool.query<UrlRecord>(query, [
    shortCode,
    userId,
    updateOriginal,
    update.originalUrl ?? null,
    updateExpiry,
    update.expiresAt ?? null,
  ]);

  return result.rows[0] ?? null;
}

export async function deactivateOwnedUrl(
  shortCode: string,
  userId: string
): Promise<UrlRecord | null> {
  const query = `
    UPDATE urls
    SET is_active = FALSE
    WHERE short_code = $1
      AND user_id = $2
      AND is_active = TRUE
    RETURNING
      id::text AS id,
      short_code AS "shortCode",
      original_url AS "originalUrl",
      created_at AS "createdAt",
      expires_at AS "expiresAt",
      is_active AS "isActive",
      user_id::text AS "userId"
  `;

  const result = await pool.query<UrlRecord>(query, [shortCode, userId]);

  return result.rows[0] ?? null;
}
