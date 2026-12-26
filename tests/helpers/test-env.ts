import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { pool } from '../../src/config/database.js';
import {
  redisClient,
  connectRedis,
  disconnectRedis,
} from '../../src/config/redis.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const migrationsDir = path.resolve(__dirname, '../../migrations');

const EXPECTED_TEST_DB = 'url_shortener_test';

export async function verifyTestDatabase(): Promise<void> {
  const result = await pool.query<{ db: string }>(
    'SELECT current_database() AS db'
  );
  const currentDb = result.rows[0]?.db;

  if (currentDb !== EXPECTED_TEST_DB) {
    throw new Error(
      `Refusing to run tests against "${currentDb}". Expected "${EXPECTED_TEST_DB}".`
    );
  }
}

export async function verifyTestRedis(): Promise<void> {
  const redisUrl = process.env.REDIS_URL ?? '';

  if (!redisUrl.endsWith('/1')) {
    throw new Error(
      `Refusing to run tests against Redis URL "${redisUrl}". Expected database /1.`
    );
  }
}

export async function ensureTestSchema(): Promise<void> {
  await verifyTestDatabase();

  const existingTables = await pool.query<{ table_name: string }>(
    `SELECT table_name
     FROM information_schema.tables
     WHERE table_schema = 'public'`
  );

  const tableNames = new Set(existingTables.rows.map((row) => row.table_name));

  if (!tableNames.has('urls')) {
    const migration001 = await readFile(
      path.join(migrationsDir, '001_create_urls.sql'),
      'utf8'
    );
    await pool.query(migration001);
  }

  const migration002 = await readFile(
    path.join(migrationsDir, '002_add_users_and_analytics.sql'),
    'utf8'
  );
  await pool.query(migration002);
}

export async function setupIntegrationEnvironment(): Promise<void> {
  await verifyTestRedis();
  await connectRedis();
  await verifyTestDatabase();
  await ensureTestSchema();
}

export async function teardownIntegrationEnvironment(): Promise<void> {
  await disconnectRedis();
  await pool.end();
}

export async function deleteRedisKeysByPattern(pattern: string): Promise<void> {
  if (!redisClient.isReady) {
    return;
  }

  const keys = await redisClient.keys(pattern);

  if (keys.length > 0) {
    await redisClient.del(keys);
  }
}

export async function cleanupTestRecords(options: {
  shortCodes?: string[];
  userIds?: string[];
  emails?: string[];
}): Promise<void> {
  await verifyTestDatabase();

  const { shortCodes = [], userIds = [], emails = [] } = options;

  if (shortCodes.length > 0) {
    await pool.query('DELETE FROM urls WHERE short_code = ANY($1::text[])', [
      shortCodes,
    ]);

    if (redisClient.isReady) {
      await redisClient.del(shortCodes.map((code) => `url:${code}`));
    }
  }

  if (userIds.length > 0) {
    await pool.query('DELETE FROM urls WHERE user_id = ANY($1::bigint[])', [
      userIds,
    ]);
    await pool.query('DELETE FROM users WHERE id = ANY($1::bigint[])', [
      userIds,
    ]);
  }

  if (emails.length > 0) {
    const normalizedEmails = emails.map((email) => email.trim().toLowerCase());
    await pool.query('DELETE FROM users WHERE email = ANY($1::text[])', [
      normalizedEmails,
    ]);
  }
}
