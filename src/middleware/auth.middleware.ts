import type { Request, Response, NextFunction } from 'express';

import jwt from 'jsonwebtoken';

import { authConfig } from '../config/auth.js';

interface AccessTokenPayload {
  sub: string;
  iat?: number;
  exp?: number;
  iss?: string;
  aud?: string | string[];
}

function extractBearerToken(authorization: string | undefined): string | null {
  if (!authorization) {
    return null;
  }

  const parts = authorization.split(' ');

  if (parts.length !== 2 || parts[0] !== 'Bearer' || !parts[1]) {
    return null;
  }

  return parts[1];
}

export function authenticate(req: Request, res: Response, next: NextFunction) {
  const token = extractBearerToken(req.headers.authorization);

  if (!token) {
    return res.status(401).json({
      error: 'Authentication required',
      message: 'Provide a valid Bearer token',
    });
  }

  try {
    const decoded = jwt.verify(token, authConfig.jwtSecret, {
      algorithms: ['HS256'],
      issuer: authConfig.issuer,
      audience: authConfig.audience,
    });

    if (typeof decoded === 'string' || typeof decoded.sub !== 'string') {
      return res.status(401).json({
        error: 'Invalid access token',
      });
    }

    const payload = decoded as AccessTokenPayload;

    req.user = {
      id: payload.sub,
    };

    next();
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      return res.status(401).json({
        error: 'Access token expired',
      });
    }

    return res.status(401).json({
      error: 'Invalid access token',
    });
  }
}

export function optionalAuthenticate(
  req: Request,
  res: Response,
  next: NextFunction
) {
  if (!req.headers.authorization) {
    return next();
  }

  return authenticate(req, res, next);
}
