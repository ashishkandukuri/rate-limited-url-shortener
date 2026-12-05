import 'dotenv/config';

import { checkDatabaseConnection, pool } from './config/database.js';

async function main() {
  try {
    await checkDatabaseConnection();
  } catch (error) {
    console.error('Database connection failed:', error);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

main();
