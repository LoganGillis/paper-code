import { describe, expect, it } from 'vitest'
import { createEchoGuard } from '@/lib/echo-guard'

describe('createEchoGuard', () => {
  it('knows the starting value', () => {
    expect(createEchoGuard('a').isEcho('a')).toBe(true)
  })

  it('recognizes an older save coming back after newer edits', () => {
    const guard = createEchoGuard('a')
    guard.sent('ab')
    guard.sent('abc')
    expect(guard.isEcho('ab')).toBe(true)
    expect(guard.isEcho('abc')).toBe(true)
  })

  it('forgets saves older than the one that came back', () => {
    const guard = createEchoGuard('a')
    guard.sent('ab')
    guard.sent('abc')
    expect(guard.isEcho('abc')).toBe(true)
    expect(guard.isEcho('ab')).toBe(false)
  })

  it('treats anything else as an outside change', () => {
    const guard = createEchoGuard('a')
    guard.sent('ab')
    expect(guard.isEcho('restored')).toBe(false)
    guard.reset('restored')
    expect(guard.isEcho('ab')).toBe(false)
    expect(guard.isEcho('restored')).toBe(true)
  })
})
