import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  test: {
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary'],
      include: ['src/lib/engine/**/*.ts', 'src/lib/auth/**/*.ts', 'src/lib/ai/**/*.ts', 'src/lib/ingestion/**/*.ts', 'src/lib/notify/**/*.ts'],
      exclude: ['**/__tests__/**', '**/*.test.ts', '**/*.test.tsx', 'src/lib/engine/types.ts'],
      thresholds: {
        lines: 85,
        functions: 85,
        statements: 85,
        branches: 75,
      },
    },
  },
});
