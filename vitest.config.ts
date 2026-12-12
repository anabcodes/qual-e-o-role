import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['{apps,services,packages}/*/test/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['{apps,services,packages}/*/src/**/*.ts'],
      reporter: ['text', 'lcov'],
      thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
    },
  },
});
