import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';

import app from '../../src/app.js';
import { pool } from '../../src/config/database.js';
import {
  setupIntegrationEnvironment,
  teardownIntegrationEnvironment,
  cleanupTestRecords,
} from '../helpers/test-env.js';
import {
  uniqueEmail,
  STRONG_TEST_PASSWORD,
  registerAndLoginTestUser,
  signTestToken,
} from '../helpers/test-data.js';

const createdEmails: string[] = [];

describe('Authentication API Integration Tests', () => {
  beforeAll(async () => {
    await setupIntegrationEnvironment();
  });

  afterAll(async () => {
    await cleanupTestRecords({ emails: createdEmails });
    await teardownIntegrationEnvironment();
  });

  describe('POST /api/auth/register', () => {
    it('should register a new user, normalize email to lowercase, and hash password with Argon2id', async () => {
      const rawEmail = uniqueEmail('reg').toUpperCase();
      const normalizedEmail = rawEmail.toLowerCase();
      createdEmails.push(normalizedEmail);

      const response = await request(app)
        .post('/api/auth/register')
        .send({ email: rawEmail, password: STRONG_TEST_PASSWORD });

      expect(response.status).toBe(201);
      expect(response.body.message).toBe('User registered successfully');
      expect(response.body.user).toMatchObject({
        email: normalizedEmail,
      });
      expect(response.body.user.id).toBeTruthy();
      expect(response.body.user.createdAt).toBeTruthy();
      expect(response.body.user.passwordHash).toBeUndefined();
      expect(response.body.user.password_hash).toBeUndefined();

      const dbResult = await pool.query<{ password_hash: string }>(
        'SELECT password_hash FROM users WHERE email = $1',
        [normalizedEmail]
      );
      expect(dbResult.rows[0]?.password_hash).toMatch(/^\$argon2id\$/);
    });

    it('should reject registration with missing fields', async () => {
      const noBody = await request(app).post('/api/auth/register').send({});
      expect(noBody.status).toBe(400);
      expect(noBody.body.error).toBe('Email and password are required');

      const noPassword = await request(app)
        .post('/api/auth/register')
        .send({ email: uniqueEmail() });
      expect(noPassword.status).toBe(400);
      expect(noPassword.body.error).toBe('Email and password are required');

      const noEmail = await request(app)
        .post('/api/auth/register')
        .send({ password: STRONG_TEST_PASSWORD });
      expect(noEmail.status).toBe(400);
      expect(noEmail.body.error).toBe('Email and password are required');
    });

    it('should reject invalid email format', async () => {
      const response = await request(app)
        .post('/api/auth/register')
        .send({ email: 'not-an-email', password: STRONG_TEST_PASSWORD });

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Invalid email format');
    });

    it('should reject passwords shorter than 12 characters', async () => {
      const response = await request(app)
        .post('/api/auth/register')
        .send({ email: uniqueEmail(), password: 'short' });

      expect(response.status).toBe(400);
      expect(response.body.error).toBe(
        'Password must be between 12 and 128 characters'
      );
    });

    it('should reject passwords longer than 128 characters', async () => {
      const response = await request(app)
        .post('/api/auth/register')
        .send({ email: uniqueEmail(), password: 'A'.repeat(129) });

      expect(response.status).toBe(400);
      expect(response.body.error).toBe(
        'Password must be between 12 and 128 characters'
      );
    });

    it('should reject duplicate email registration case-insensitively', async () => {
      const email = uniqueEmail('dup');
      createdEmails.push(email);

      const first = await request(app)
        .post('/api/auth/register')
        .send({ email, password: STRONG_TEST_PASSWORD });
      expect(first.status).toBe(201);

      const second = await request(app)
        .post('/api/auth/register')
        .send({ email: email.toUpperCase(), password: STRONG_TEST_PASSWORD });
      expect(second.status).toBe(409);
      expect(second.body.error).toBe(
        'An account with this email already exists'
      );
    });
  });

  describe('POST /api/auth/login', () => {
    it('should login successfully and return a Bearer JWT', async () => {
      const email = uniqueEmail('login');
      createdEmails.push(email);

      await request(app)
        .post('/api/auth/register')
        .send({ email, password: STRONG_TEST_PASSWORD });

      const response = await request(app)
        .post('/api/auth/login')
        .send({ email: email.toUpperCase(), password: STRONG_TEST_PASSWORD });

      expect(response.status).toBe(200);
      expect(response.body.message).toBe('Login successful');
      expect(response.body.tokenType).toBe('Bearer');
      expect(response.body.expiresIn).toBe(900);
      expect(typeof response.body.accessToken).toBe('string');
      expect(response.body.user.email).toBe(email);
    });

    it('should reject incorrect password', async () => {
      const email = uniqueEmail('wrong-pw');
      createdEmails.push(email);

      await request(app)
        .post('/api/auth/register')
        .send({ email, password: STRONG_TEST_PASSWORD });

      const response = await request(app)
        .post('/api/auth/login')
        .send({ email, password: 'WrongPassword123!' });

      expect(response.status).toBe(401);
      expect(response.body.error).toBe('Invalid email or password');
    });

    it('should reject nonexistent user', async () => {
      const response = await request(app)
        .post('/api/auth/login')
        .send({ email: uniqueEmail('missing'), password: STRONG_TEST_PASSWORD });

      expect(response.status).toBe(401);
      expect(response.body.error).toBe('Invalid email or password');
    });

    it('should reject missing credentials', async () => {
      const response = await request(app).post('/api/auth/login').send({});

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Email and password are required');
    });
  });

  describe('GET /api/auth/me', () => {
    it('should return authenticated user profile for valid JWT', async () => {
      const created = await registerAndLoginTestUser();
      createdEmails.push(created.email);

      const response = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${created.accessToken}`);

      expect(response.status).toBe(200);
      expect(response.body.user.id).toBe(created.user.id);
      expect(response.body.user.email).toBe(created.email);
    });

    it('should return 401 when Authorization header is missing', async () => {
      const response = await request(app).get('/api/auth/me');

      expect(response.status).toBe(401);
      expect(response.body.error).toBe('Authentication required');
    });

    it('should return 401 for invalid JWT', async () => {
      const response = await request(app)
        .get('/api/auth/me')
        .set('Authorization', 'Bearer invalid.jwt.token');

      expect(response.status).toBe(401);
      expect(response.body.error).toBe('Invalid access token');
    });

    it('should return 401 for expired JWT', async () => {
      const expiredToken = signTestToken('999999', { expiresIn: '-10s' });

      const response = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${expiredToken}`);

      expect(response.status).toBe(401);
      expect(response.body.error).toBe('Access token expired');
    });

    it('should return 401 when token references a deleted/nonexistent user', async () => {
      const ghostToken = signTestToken('999999999');

      const response = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${ghostToken}`);

      expect(response.status).toBe(401);
      expect(response.body.error).toBe('User no longer exists');
    });
  });
});
