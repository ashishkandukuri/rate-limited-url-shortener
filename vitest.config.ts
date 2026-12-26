import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',

    include: ['tests/**/*.test.ts'],

    setupFiles: ['./tests/setup.ts'],

    globals: false,

    clearMocks: true,
    restoreMocks: true,

    // Run test files sequentially so integration suites do not race on
    // shared Redis DB 1 rate-limit keys or PostgreSQL test state.
    fileParallelism: false,

    testTimeout: 15000,
    hookTimeout: 15000,

    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      include: ['src/**/*.ts'],
      exclude: [
        'src/server.ts',
        'src/db-test.ts',
        'src/scripts/**',
        'src/**/*.d.ts',
      ],
    },
  },
});
