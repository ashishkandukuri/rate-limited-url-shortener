import { pool } from '../config/database.js';

import type { UserRecord, PublicUser } from '../types/user.js';

export async function createUser(
  email: string,
  passwordHash: string
): Promise<PublicUser> {
  const query = `
        INSERT INTO users (email, password_hash)
        VALUES ($1, $2)
        RETURNING
            id::text AS id,
            email,
            created_at AS "createdAt"
    `;

  const result = await pool.query<PublicUser>(query, [email, passwordHash]);

  const user = result.rows[0];

  if (!user) {
    throw new Error('Failed to create user');
  }

  return user;
}

export async function findUserByEmail(
  email: string
): Promise<UserRecord | null> {
  const query = `
        SELECT
            id::text AS id,
            email,
            password_hash AS "passwordHash",
            created_at AS "createdAt"
        FROM users
        WHERE email = $1
        LIMIT 1
    `;

  const result = await pool.query<UserRecord>(query, [email]);

  return result.rows[0] ?? null;
}

export async function findUserById(id: string): Promise<PublicUser | null> {
  const query = `
        SELECT
            id::text AS id,
            email,
            created_at AS "createdAt"
        FROM users
        WHERE id = $1
        LIMIT 1
    `;

  const result = await pool.query<PublicUser>(query, [id]);

  return result.rows[0] ?? null;
}
