import argon2 from 'argon2';
import jwt from 'jsonwebtoken';

import { authConfig } from '../config/auth.js';

import {
  createUser,
  findUserByEmail,
  findUserById,
} from '../repositories/user.repository.js';

import type { PublicUser } from '../types/user.js';

export async function registerUser(
  email: string,
  password: string
): Promise<PublicUser> {
  const normalizedEmail = email.trim().toLowerCase();

  const existingUser = await findUserByEmail(normalizedEmail);

  if (existingUser) {
    throw new Error('EMAIL_ALREADY_EXISTS');
  }

  const passwordHash = await argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 4,
  });

  return createUser(normalizedEmail, passwordHash);
}

export async function loginUser(
  email: string,
  password: string
): Promise<{ user: PublicUser; accessToken: string }> {
  const normalizedEmail = email.trim().toLowerCase();

  const user = await findUserByEmail(normalizedEmail);

  if (!user) {
    throw new Error('INVALID_CREDENTIALS');
  }

  const passwordMatches = await argon2.verify(user.passwordHash, password);

  if (!passwordMatches) {
    throw new Error('INVALID_CREDENTIALS');
  }

  const accessToken = jwt.sign({}, authConfig.jwtSecret, {
    subject: user.id,
    expiresIn: '15m',
    issuer: authConfig.issuer,
    audience: authConfig.audience,
    algorithm: 'HS256',
  });

  return {
    user: {
      id: user.id,
      email: user.email,
      createdAt: user.createdAt,
    },
    accessToken,
  };
}

export async function getAuthenticatedUser(
  userId: string
): Promise<PublicUser | null> {
  return findUserById(userId);
}
