import type { Request, Response, NextFunction } from 'express';

import {
  listUserUrls,
  updateUserUrl,
  deactivateUserUrl,
} from '../services/url-management.service.js';

function getAuthenticatedUserId(req: Request): string | null {
  const userId = req.user?.id;

  return typeof userId === 'string' && userId.trim() ? userId : null;
}

function getShortCode(req: Request): string | null {
  const param = req.params.shortCode;

  if (typeof param !== 'string' || !param.trim()) {
    return null;
  }

  return param.trim();
}

function parseOptionalDate(value: unknown): Date | null | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (value === null) {
    return null;
  }

  if (typeof value !== 'string' || !value.trim()) {
    throw new Error('INVALID_EXPIRY');
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw new Error('INVALID_EXPIRY');
  }

  if (date.getTime() <= Date.now()) {
    throw new Error('EXPIRY_MUST_BE_FUTURE');
  }

  return date;
}

function validateHttpUrl(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) {
    return null;
  }

  try {
    const parsed = new URL(value.trim());

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }

    return parsed.toString();
  } catch {
    return null;
  }
}

export async function listMyUrlsController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const userId = getAuthenticatedUserId(req);

    if (!userId) {
      return res.status(401).json({
        error: 'Authentication required',
      });
    }

    const urls = await listUserUrls(userId);

    return res.status(200).json({
      count: urls.length,
      urls,
    });
  } catch (error) {
    next(error);
  }
}

export async function updateMyUrlController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const userId = getAuthenticatedUserId(req);

    if (!userId) {
      return res.status(401).json({
        error: 'Authentication required',
      });
    }

    const shortCode = getShortCode(req);

    if (!shortCode) {
      return res.status(400).json({
        error: 'Short code is required',
      });
    }

    const body = req.body as {
      url?: unknown;
      expiresAt?: unknown;
    };

    const update: {
      originalUrl?: string;
      expiresAt?: Date | null;
    } = {};

    if (body.url !== undefined) {
      const originalUrl = validateHttpUrl(body.url);

      if (!originalUrl) {
        return res.status(400).json({
          error: 'A valid HTTP or HTTPS URL is required',
        });
      }

      update.originalUrl = originalUrl;
    }

    if (body.expiresAt !== undefined) {
      const parsedExpiry = parseOptionalDate(body.expiresAt);

      // Avoid assigning undefined with exactOptionalPropertyTypes.
      if (parsedExpiry !== undefined) {
        update.expiresAt = parsedExpiry;
      }
    }

    if (Object.keys(update).length === 0) {
      return res.status(400).json({
        error: 'Provide url or expiresAt to update',
      });
    }

    const record = await updateUserUrl(shortCode, userId, update);

    if (!record) {
      return res.status(404).json({
        error: 'URL not found',
      });
    }

    return res.status(200).json({
      message: 'URL updated successfully',
      url: record,
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'INVALID_EXPIRY') {
      return res.status(400).json({
        error: 'Invalid expiresAt value',
      });
    }

    if (error instanceof Error && error.message === 'EXPIRY_MUST_BE_FUTURE') {
      return res.status(400).json({
        error: 'Expiry date must be in the future',
      });
    }

    next(error);
  }
}

export async function deactivateMyUrlController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const userId = getAuthenticatedUserId(req);

    if (!userId) {
      return res.status(401).json({
        error: 'Authentication required',
      });
    }

    const shortCode = getShortCode(req);

    if (!shortCode) {
      return res.status(400).json({
        error: 'Short code is required',
      });
    }

    const record = await deactivateUserUrl(shortCode, userId);

    if (!record) {
      return res.status(404).json({
        error: 'URL not found',
      });
    }

    return res.status(200).json({
      message: 'URL deactivated successfully',
      shortCode: record.shortCode,
    });
  } catch (error) {
    next(error);
  }
}
