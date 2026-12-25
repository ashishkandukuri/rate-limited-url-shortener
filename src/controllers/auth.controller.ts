import type { Request, Response, NextFunction } from 'express';

import {
  registerUser,
  loginUser,
  getAuthenticatedUser,
} from '../services/auth.service.js';

interface AuthRequestBody {
  email?: unknown;
  password?: unknown;
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === '23505'
  );
}

export async function registerController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const body = req.body as AuthRequestBody;

    const email = body.email;
    const password = body.password;

    if (typeof email !== 'string' || typeof password !== 'string') {
      return res.status(400).json({
        error: 'Email and password are required',
      });
    }

    if (!isValidEmail(email)) {
      return res.status(400).json({
        error: 'Invalid email format',
      });
    }

    if (password.length < 12 || password.length > 128) {
      return res.status(400).json({
        error: 'Password must be between 12 and 128 characters',
      });
    }

    const user = await registerUser(email, password);

    return res.status(201).json({
      message: 'User registered successfully',
      user,
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'EMAIL_ALREADY_EXISTS') {
      return res.status(409).json({
        error: 'An account with this email already exists',
      });
    }

    if (isUniqueViolation(error)) {
      return res.status(409).json({
        error: 'An account with this email already exists',
      });
    }

    next(error);
  }
}

export async function loginController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const body = req.body as AuthRequestBody;

    const email = body.email;
    const password = body.password;

    if (typeof email !== 'string' || typeof password !== 'string') {
      return res.status(400).json({
        error: 'Email and password are required',
      });
    }

    const result = await loginUser(email, password);

    return res.status(200).json({
      message: 'Login successful',
      user: result.user,
      accessToken: result.accessToken,
      tokenType: 'Bearer',
      expiresIn: 900,
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'INVALID_CREDENTIALS') {
      return res.status(401).json({
        error: 'Invalid email or password',
      });
    }

    next(error);
  }
}

export async function meController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({
        error: 'Authentication required',
      });
    }

    const user = await getAuthenticatedUser(userId);

    if (!user) {
      return res.status(401).json({
        error: 'User no longer exists',
      });
    }

    return res.status(200).json({ user });
  } catch (error) {
    next(error);
  }
}
