import type { Request, Response, NextFunction } from 'express';

/**
 * Lightweight structured JSON request logger.
 * Logs only safe HTTP metadata — never headers, cookies, query strings, or bodies.
 */
export function requestLogger(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (process.env.NODE_ENV === 'test') {
    next();
    return;
  }

  const start = process.hrtime.bigint();

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - start) / 1_000_000;
    const status = res.statusCode;

    const level = status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info';

    const logEntry = {
      timestamp: new Date().toISOString(),
      level,
      method: req.method,
      path: req.path,
      status,
      durationMs: Math.round(durationMs * 100) / 100,
    };

    const output = JSON.stringify(logEntry);

    if (level === 'error') {
      console.error(output);
    } else if (level === 'warn') {
      console.warn(output);
    } else {
      console.log(output);
    }
  });

  next();
}
