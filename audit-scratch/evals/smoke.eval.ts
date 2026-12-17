import { describe, expect, it } from 'vitest'
import { DEFAULT_FEATURES } from '../../src/core/features'

describe('E-000 harness smoke', () => {
  it('imports product code read-only', () => {
    expect(DEFAULT_FEATURES.camMprOutput).toBe(false)
  })
})
