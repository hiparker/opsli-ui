import { defineConfig } from 'vitest/config'
export default defineConfig({
  test: {
    include: ['packages/**/*.test.{ts,tsx}'],
    environment: 'jsdom',
    coverage: {
      provider: 'v8',
      include: ['packages/{api,core,shared}/src/**/*.ts', 'packages/business/src/**/*.ts'],
      exclude: ['**/*.test.*', '**/*.d.ts'],
      thresholds: { lines: 85, branches: 85, functions: 85, statements: 85 },
    },
  },
})
