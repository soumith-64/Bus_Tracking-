import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: [
      'packages/**/*.test.ts',
      'functions/**/*.test.ts',
      'apps/**/*.test.ts',
    ],
  },
  resolve: {
    alias: {
      '@bus-track/shared': path.resolve(__dirname, 'packages/shared/src/index.ts'),
      '@bus-track/ui': path.resolve(__dirname, 'packages/ui/src/index.ts'),
    },
  },
});
