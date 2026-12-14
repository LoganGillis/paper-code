import { describe, expect, it } from 'vitest'
import { keyLabel, SHORTCUTS } from './shortcuts'

describe('shortcuts', () => {
  it('reads keys for each platform', () => {
    expect(keyLabel('mod', true)).toBe('⌘')
    expect(keyLabel('mod', false)).toBe('Ctrl')
    expect(keyLabel('shift', false)).toBe('Shift')
    expect(keyLabel('K', true)).toBe('K')
  })

  it('lists each shortcut once per group', () => {
    for (const group of SHORTCUTS) {
      const labels = group.items.map((item) => item.label)
      expect(new Set(labels).size).toBe(labels.length)
    }
  })
})
