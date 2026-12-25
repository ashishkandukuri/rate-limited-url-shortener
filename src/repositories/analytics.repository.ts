import { pool } from '../config/database.js';

export async function recordUrlClick(
  urlId: string,
  referrer: string | null,
  userAgent: string | null
): Promise<void> {
  const query = `
        INSERT INTO url_clicks (
            url_id,
            referrer,
            user_agent
        )
        VALUES ($1, $2, $3)
    `;

  await pool.query(query, [urlId, referrer, userAgent]);
}

export async function getUrlAnalytics(shortCode: string, userId: string) {
  const query = `
        SELECT
            u.short_code AS "shortCode",
            COUNT(c.id)::text AS "totalClicks",
            MIN(c.clicked_at) AS "firstClick",
            MAX(c.clicked_at) AS "lastClick"
        FROM urls u
        LEFT JOIN url_clicks c
            ON c.url_id = u.id
        WHERE u.short_code = $1
          AND u.user_id = $2
        GROUP BY u.id, u.short_code
    `;

  const result = await pool.query(query, [shortCode, userId]);

  return result.rows[0] ?? null;
}

export async function getDailyUrlClicks(shortCode: string, userId: string) {
  const query = `
        SELECT
            DATE(c.clicked_at) AS date,
            COUNT(*)::text AS clicks
        FROM urls u
        JOIN url_clicks c
            ON c.url_id = u.id
        WHERE u.short_code = $1
          AND u.user_id = $2
        GROUP BY DATE(c.clicked_at)
        ORDER BY date DESC
        LIMIT 30
    `;

  const result = await pool.query(query, [shortCode, userId]);

  return result.rows;
}
