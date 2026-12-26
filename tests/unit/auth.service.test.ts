import { describe, it, expect, vi, beforeEach } from 'vitest';
import argon2 from 'argon2';
import jwt from 'jsonwebtoken';

vi.mock('../../src/repositories/user.repository.js', () => ({
  createUser: vi.fn(),
  findUserByEmail: vi.fn(),
  findUserById: vi.fn(),
}));

import {
  registerUser,
  loginUser,
  getAuthenticatedUser,
} from '../../src/services/auth.service.js';
import {
  createUser,
  findUserByEmail,
  findUserById,
} from '../../src/repositories/user.repository.js';
import { authConfig } from '../../src/config/auth.js';

describe('auth service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('registerUser', () => {
    it('should normalize email, hash password with Argon2id, and create user', async () => {
      const createdAt = new Date();
      vi.mocked(findUserByEmail).mockResolvedValue(null);
      vi.mocked(createUser).mockImplementation(async (email, hash) => ({
        id: '1',
        email,
        createdAt,
      }));

      const result = await registerUser(
        '  Alice@Example.COM  ',
        'StrongPassword123!'
      );

      expect(findUserByEmail).toHaveBeenCalledWith('alice@example.com');
      expect(createUser).toHaveBeenCalledTimes(1);

      const passedHash = vi.mocked(createUser).mock.calls[0]?.[1];
      expect(passedHash).toMatch(/^\$argon2id\$/);
      expect(await argon2.verify(passedHash!, 'StrongPassword123!')).toBe(true);
      expect(await argon2.verify(passedHash!, 'WrongPassword123!')).toBe(false);

      expect(result).toEqual({
        id: '1',
        email: 'alice@example.com',
        createdAt,
      });
    });

    it('should throw EMAIL_ALREADY_EXISTS if email is already registered', async () => {
      vi.mocked(findUserByEmail).mockResolvedValue({
        id: '1',
        email: 'alice@example.com',
        passwordHash: '$argon2id$existing',
        createdAt: new Date(),
      });

      await expect(
        registerUser('Alice@Example.com', 'StrongPassword123!')
      ).rejects.toThrow('EMAIL_ALREADY_EXISTS');

      expect(createUser).not.toHaveBeenCalled();
    });
  });

  describe('loginUser', () => {
    it('should verify password and return user with valid HS256 JWT', async () => {
      const createdAt = new Date();
      const passwordHash = await argon2.hash('CorrectPassword123!', {
        type: argon2.argon2id,
      });

      vi.mocked(findUserByEmail).mockResolvedValue({
        id: '42',
        email: 'bob@example.com',
        passwordHash,
        createdAt,
      });

      const result = await loginUser('  BOB@example.com ', 'CorrectPassword123!');

      expect(findUserByEmail).toHaveBeenCalledWith('bob@example.com');
      expect(result.user).toEqual({
        id: '42',
        email: 'bob@example.com',
        createdAt,
      });

      const decoded = jwt.verify(result.accessToken, authConfig.jwtSecret, {
        algorithms: ['HS256'],
        issuer: authConfig.issuer,
        audience: authConfig.audience,
      }) as jwt.JwtPayload;

      expect(decoded.sub).toBe('42');
      expect(decoded.iss).toBe(authConfig.issuer);
      expect(decoded.aud).toBe(authConfig.audience);
    });

    it('should throw INVALID_CREDENTIALS for nonexistent user', async () => {
      vi.mocked(findUserByEmail).mockResolvedValue(null);

      await expect(
        loginUser('nobody@example.com', 'CorrectPassword123!')
      ).rejects.toThrow('INVALID_CREDENTIALS');
    });

    it('should throw INVALID_CREDENTIALS for incorrect password', async () => {
      const passwordHash = await argon2.hash('CorrectPassword123!', {
        type: argon2.argon2id,
      });

      vi.mocked(findUserByEmail).mockResolvedValue({
        id: '42',
        email: 'bob@example.com',
        passwordHash,
        createdAt: new Date(),
      });

      await expect(
        loginUser('bob@example.com', 'WrongPassword123!')
      ).rejects.toThrow('INVALID_CREDENTIALS');
    });
  });

  describe('getAuthenticatedUser', () => {
    it('should delegate to findUserById', async () => {
      const user = {
        id: '10',
        email: 'user@example.com',
        createdAt: new Date(),
      };
      vi.mocked(findUserById).mockResolvedValue(user);

      await expect(getAuthenticatedUser('10')).resolves.toEqual(user);
      expect(findUserById).toHaveBeenCalledWith('10');
    });
  });
});
