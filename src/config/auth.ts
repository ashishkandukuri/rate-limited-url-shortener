import 'dotenv/config';

const jwtSecret = process.env.JWT_SECRET;

if (!jwtSecret || Buffer.byteLength(jwtSecret, 'utf8') < 32) {
  throw new Error('JWT_SECRET must be configured with at least 32 bytes');
}

export const authConfig = {
  jwtSecret,
  jwtExpiresIn: '15m',
  issuer: 'rate-limited-url-shortener',
  audience: 'rate-limited-url-shortener-api',
};
