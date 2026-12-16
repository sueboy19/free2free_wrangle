import { defineConfig } from 'vitest/config';

// These tests use HTTP against the runner's local Worker, with one D1 per run.
export default defineConfig({
  test: { include: ['test/e2e/**/*.test.ts'], fileParallelism: false, testTimeout: 15000 },
});
