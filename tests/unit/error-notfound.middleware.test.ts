import { describe, it, expect, vi } from 'vitest';
import type { Request, Response, NextFunction } from 'express';

import { notFoundHandler } from '../../src/middleware/not-found.middleware.js';
import { errorHandler } from '../../src/middleware/error.middleware.js';

function createMockResponse(headersSent = false) {
  const res = {
    headersSent,
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  };
  return res as unknown as Response & {
    status: ReturnType<typeof vi.fn>;
    json: ReturnType<typeof vi.fn>;
  };
}

describe('notFoundHandler and errorHandler middleware', () => {
  it('notFoundHandler should return 404 JSON with originalUrl', () => {
    const req = { originalUrl: '/does/not/exist' } as Request;
    const res = createMockResponse();

    notFoundHandler(req, res);

    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({
      error: 'Route not found',
      path: '/does/not/exist',
    });
  });

  it('errorHandler should return 500 JSON when headers have not been sent', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const err = new Error('Boom');
    const req = {} as Request;
    const res = createMockResponse(false);
    const next = vi.fn() as unknown as NextFunction;

    errorHandler(err, req, res, next);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({
      error: 'Internal server error',
    });
    expect(next).not.toHaveBeenCalled();
  });

  it('errorHandler should delegate to next when headers have already been sent', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const err = new Error('After headers');
    const req = {} as Request;
    const res = createMockResponse(true);
    const next = vi.fn() as unknown as NextFunction;

    errorHandler(err, req, res, next);

    expect(res.status).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(err);
  });
});
