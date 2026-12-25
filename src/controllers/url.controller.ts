import type { Request, Response, NextFunction } from 'express';

import { createShortUrl, getShortUrl } from '../services/url.service.js';

import { recordUrlClick } from '../repositories/analytics.repository.js';

interface CreateUrlBody {
  url?: unknown;
}

export async function createUrlController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const body = req.body as CreateUrlBody | undefined;
    const url = body?.url;

    if (typeof url !== 'string' || url.trim() === '') {
      return res.status(400).json({
        error: 'URL is required',
      });
    }

    let parsedUrl: URL;

    try {
      parsedUrl = new URL(url.trim());
    } catch {
      return res.status(400).json({
        error: 'Invalid URL',
      });
    }

    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
      return res.status(400).json({
        error: 'Only HTTP and HTTPS URLs are allowed',
      });
    }

    const record = await createShortUrl(
      parsedUrl.toString(),
      req.user?.id ?? null
    );

    const baseUrl = process.env.BASE_URL ?? 'http://localhost:3000';

    return res.status(201).json({
      message: 'Short URL created successfully',
      id: record.id,
      originalUrl: record.originalUrl,
      shortCode: record.shortCode,
      shortUrl: `${baseUrl}/${record.shortCode}`,
      createdAt: record.createdAt,
    });
  } catch (error) {
    next(error);
  }
}

export async function redirectController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const param = req.params.shortCode;

    const shortCode = typeof param === 'string' ? param.trim() : '';

    if (!shortCode) {
      return res.status(400).json({
        error: 'Invalid short code',
      });
    }

    const record = await getShortUrl(shortCode);

    if (!record || !record.isActive) {
      return res.status(404).json({
        error: 'Short URL not found',
      });
    }

    if (record.expiresAt && record.expiresAt.getTime() <= Date.now()) {
      return res.status(410).json({
        error: 'Short URL has expired',
      });
    }

    // Record click analytics without blocking the redirect.
    try {
      await recordUrlClick(
        record.id,
        req.get('referer') ?? null,
        req.get('user-agent') ?? null
      );
    } catch (analyticsError) {
      console.error('Failed to record URL click:', analyticsError);
    }

    return res.redirect(302, record.originalUrl);
  } catch (error) {
    next(error);
  }
}
