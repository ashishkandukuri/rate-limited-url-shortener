import { describe, it, expect, vi } from 'vitest';
import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

import {
  authenticate,
  optionalAuthenticate,
} from '../../src/middleware/auth.middleware.js';
import { authConfig } from '../../src/config/auth.js';

function createMockResponse() {
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  };
  return res as unknown as Response & {
    status: ReturnType<typeof vi.fn>;
    json: ReturnType<typeof vi.fn>;
  };
}

function createValidToken(subject = '42', overrides: jwt.SignOptions = {}) {
  return jwt.sign({}, authConfig.jwtSecret, {
    subject,
    expiresIn: '15m',
    issuer: authConfig.issuer,
    audience: authConfig.audience,
    algorithm: 'HS256',
    ...overrides,
  });
}

describe('auth middleware', () => {
  describe('authenticate', () => {
    it('should attach req.user and call next for a valid Bearer token', () => {
      const token = createValidToken('99');
      const req = {
        headers: { authorization: `Bearer ${token}` },
      } as Request;
      const res = createMockResponse();
      const next = vi.fn() as unknown as NextFunction;

      authenticate(req, res, next);

      expect(req.user).toEqual({ id: '99' });
      expect(next).toHaveBeenCalledTimes(1);
      expect(res.status).not.toHaveBeenCalled();
    });

    it('should return 401 when authorization header is missing', () => {
      const req = { headers: {} } as Request;
      const res = createMockResponse();
      const next = vi.fn() as unknown as NextFunction;

      authenticate(req, res, next);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith({
        error: 'Authentication required',
        message: 'Provide a valid Bearer token',
      });
      expect(next).not.toHaveBeenCalled();
    });

    it('should return 401 for malformed authorization headers', () => {
      const invalidHeaders = [
        'Basic abc123',
        'Bearer',
        'Bearer ',
        'Bearer token1 extra',
        'just-a-token',
      ];

      for (const header of invalidHeaders) {
        const req = { headers: { authorization: header } } as Request;
        const res = createMockResponse();
        const next = vi.fn() as unknown as NextFunction;

        authenticate(req, res, next);

        expect(res.status).toHaveBeenCalledWith(401);
        expect(next).not.toHaveBeenCalled();
      }
    });

    it('should return 401 for an invalid/malformed JWT', () => {
      const req = {
        headers: { authorization: 'Bearer not.a.jwt' },
      } as Request;
      const res = createMockResponse();
      const next = vi.fn() as unknown as NextFunction;

      authenticate(req, res, next);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith({ error: 'Invalid access token' });
      expect(next).not.toHaveBeenCalled();
    });

    it('should return 401 for an expired JWT', () => {
      const expiredToken = createValidToken('42', { expiresIn: '-10s' });
      const req = {
        headers: { authorization: `Bearer ${expiredToken}` },
      } as Request;
      const res = createMockResponse();
      const next = vi.fn() as unknown as NextFunction;

      authenticate(req, res, next);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith({ error: 'Access token expired' });
      expect(next).not.toHaveBeenCalled();
    });

    it('should return 401 for a token with wrong issuer or audience', () => {
      const wrongIssuer = createValidToken('42', { issuer: 'wrong-issuer' });
      const wrongAudience = createValidToken('42', {
        audience: 'wrong-audience',
      });

      for (const token of [wrongIssuer, wrongAudience]) {
        const req = {
          headers: { authorization: `Bearer ${token}` },
        } as Request;
        const res = createMockResponse();
        const next = vi.fn() as unknown as NextFunction;

        authenticate(req, res, next);

        expect(res.status).toHaveBeenCalledWith(401);
        expect(res.json).toHaveBeenCalledWith({
          error: 'Invalid access token',
        });
        expect(next).not.toHaveBeenCalled();
      }
    });

    it('should return 401 when token is missing sub claim', () => {
      const tokenWithoutSub = jwt.sign({}, authConfig.jwtSecret, {
        expiresIn: '15m',
        issuer: authConfig.issuer,
        audience: authConfig.audience,
        algorithm: 'HS256',
      });
      const req = {
        headers: { authorization: `Bearer ${tokenWithoutSub}` },
      } as Request;
      const res = createMockResponse();
      const next = vi.fn() as unknown as NextFunction;

      authenticate(req, res, next);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith({ error: 'Invalid access token' });
      expect(next).not.toHaveBeenCalled();
    });
  });

  describe('optionalAuthenticate', () => {
    it('should call next without req.user when authorization header is absent', () => {
      const req = { headers: {} } as Request;
      const res = createMockResponse();
      const next = vi.fn() as unknown as NextFunction;

      optionalAuthenticate(req, res, next);

      expect(req.user).toBeUndefined();
      expect(next).toHaveBeenCalledTimes(1);
    });

    it('should authenticate when authorization header is present', () => {
      const token = createValidToken('7');
      const req = {
        headers: { authorization: `Bearer ${token}` },
      } as Request;
      const res = createMockResponse();
      const next = vi.fn() as unknown as NextFunction;

      optionalAuthenticate(req, res, next);

      expect(req.user).toEqual({ id: '7' });
      expect(next).toHaveBeenCalledTimes(1);
    });

    it('should reject with 401 when authorization header is present but invalid', () => {
      const req = {
        headers: { authorization: 'Bearer invalid-token' },
      } as Request;
      const res = createMockResponse();
      const next = vi.fn() as unknown as NextFunction;

      optionalAuthenticate(req, res, next);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(next).not.toHaveBeenCalled();
    });
  });
});
