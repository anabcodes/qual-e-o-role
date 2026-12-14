import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['{apps,services,packages}/*/test/**/*.test.{ts,tsx}', 'infra/test/**/*.test.ts'],
    // O synth do CDK usa bastante CPU: prazo folgado evita falha intermitente na CI.
    testTimeout: 60_000,
    coverage: {
      provider: 'v8',
      include: ['{apps,services,packages}/*/src/**/*.{ts,tsx}', 'infra/lib/**/*.ts'],
      reporter: ['text', 'lcov'],
      thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
    },
  },
});
