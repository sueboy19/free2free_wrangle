import { defineConfig } from 'vite';
import base from '../vite.config';

// Parallel desktop and mobile runs must not replace each other's optimized modules.
export default defineConfig({
  ...base,
  cacheDir: 'node_modules/.vite-e2e-' + process.env.E2E_SUITE,
  optimizeDeps: { include: ['date-fns'] },
});
