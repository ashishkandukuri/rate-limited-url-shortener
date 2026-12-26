import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import request from 'supertest';

import app from '../../src/app.js';
import { authConfig } from '../../src/config/auth.js';
import { pool } from '../../src/config/database.js';
import type { PublicUser } from '../../src/types/user.js';

export function uniqueEmail(prefix = 'test-user'): string {
  return `${prefix}-${randomUUID()}@example.com`;
}

export function uniqueUrl(pathPrefix = 'page'): string {
  return `https://example.com/${pathPrefix}/${randomUUID()}`;
}

export const STRONG_TEST_PASSWORD = 'TestPassword123!';

export interface CreatedTestUser {
  user: PublicUser;
  email: string;
  password: string;
  accessToken: string;
}

export async function registerAndLoginTestUser(
  options: { email?: string; password?: string } = {}
): Promise<CreatedTestUser> {
  const email = options.email ?? uniqueEmail();
  const password = options.password ?? STRONG_TEST_PASSWORD;

  const registerResponse = await request(app)
    .post('/api/auth/register')
    .send({ email, password });

  if (registerResponse.status !== 201) {
    throw new Error(
      `Failed to register test user (${registerResponse.status}): ${JSON.stringify(registerResponse.body)}`
    );
  }

  const loginResponse = await request(app)
    .post('/api/auth/login')
    .send({ email, password });

  if (loginResponse.status !== 200) {
    throw new Error(
      `Failed to login test user (${loginResponse.status}): ${JSON.stringify(loginResponse.body)}`
    );
  }

  return {
    user: loginResponse.body.user as PublicUser,
    email,
    password,
    accessToken: loginResponse.body.accessToken as string,
  };
}

export function signTestToken(
  userId: string,
  options: {
    expiresIn?: jwt.SignOptions['expiresIn'];
    issuer?: string;
    audience?: string;
    secret?: string;
  } = {}
): string {
  return jwt.sign({}, options.secret ?? authConfig.jwtSecret, {
    subject: userId,
    expiresIn: options.expiresIn ?? '15m',
    issuer: options.issuer ?? authConfig.issuer,
    audience: options.audience ?? authConfig.audience,
    algorithm: 'HS256',
  });
}

export async function setUrlExpiration(
  shortCode: string,
  expiresAt: Date | null
): Promise<void> {
  await pool.query(
    'UPDATE urls SET expires_at = $1 WHERE short_code = $2',
    [expiresAt, shortCode]
  );
}

export async function setUrlActive(
  shortCode: string,
  isActive: boolean
): Promise<void> {
  await pool.query(
    'UPDATE urls SET is_active = $1 WHERE short_code = $2',
    [isActive, shortCode]
  );
}
