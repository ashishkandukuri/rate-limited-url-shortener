import dotenv from 'dotenv';

dotenv.config({
  path: '.env.test',
  override: true,
});

const databaseUrl = process.env.DATABASE_URL;
const redisUrl = process.env.REDIS_URL;

if (!databaseUrl?.includes('url_shortener_test')) {
  throw new Error('Tests must use the dedicated url_shortener_test database');
}

if (!redisUrl?.endsWith('/1')) {
  throw new Error('Tests must use Redis database 1');
}
