import { describe, expect, it } from 'vitest'
import { tidyMenu, type MenuEntry } from '@/lib/grid-menu'

const item = (label: string): MenuEntry => ({ id: label, label })

describe('tidyMenu', () => {
  it('drops stray separators and empty groups', () => {
    const tidy = tidyMenu([
      'separator',
      item('a'),
      'separator',
      'separator',
      { label: 'empty', items: ['separator'] },
      item('b'),
      'separator'
    ])
    expect(tidy.map((entry) => (entry === 'separator' ? '-' : entry.label))).toEqual([
      'a',
      '-',
      'b'
    ])
  })
})
