// Audit-only vitest config. Runs ONLY the evals under audit-scratch/; the product suite (tests/**) is untouched.
// Run: npx vitest run --config audit-scratch/vitest.config.ts [file filter]
import path from 'node:path'
import { defineConfig } from 'vitest/config'

const root = path.resolve(import.meta.dirname, '..')

export default defineConfig({
  root,
  resolve: { alias: { '@': path.resolve(root, 'src') } },
  test: {
    environment: 'node',
    include: ['audit-scratch/evals/**/*.eval.ts'],
    testTimeout: 120_000,
  },
})
