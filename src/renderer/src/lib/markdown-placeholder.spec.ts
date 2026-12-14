import { describe, expect, it } from 'vitest'
import { placeholderFor } from '@/lib/markdown-placeholder'

const hint = "Type '/' for commands"

describe('placeholderFor', () => {
  it('names the kind of block', () => {
    expect(placeholderFor({ name: 'heading', level: 2 }, 'doc', false, hint)).toBe('Heading 2')
    expect(placeholderFor({ name: 'paragraph' }, 'taskItem', false, hint)).toBe('To-do')
    expect(placeholderFor({ name: 'paragraph' }, 'listItem', false, hint)).toBe('List')
    expect(placeholderFor({ name: 'paragraph' }, 'blockquote', false, hint)).toBe('Quote')
    expect(placeholderFor({ name: 'detailsSummary' }, 'details', false, hint)).toBe('Toggle')
  })

  it('offers the slash menu on an empty line and the page hint on an empty page', () => {
    expect(placeholderFor({ name: 'paragraph' }, 'doc', false, 'Write')).toBe(hint)
    expect(placeholderFor({ name: 'paragraph' }, 'column', false, 'Write')).toBe(hint)
    expect(placeholderFor({ name: 'paragraph' }, 'doc', true, 'Write')).toBe('Write')
  })

  it('stays quiet in table cells, code, and locked pages', () => {
    expect(placeholderFor({ name: 'paragraph' }, 'tableCell', false, 'Write')).toBe('')
    expect(placeholderFor({ name: 'codeBlock' }, 'doc', false, 'Write')).toBe('')
    expect(placeholderFor({ name: 'paragraph' }, 'doc', false, '')).toBe('')
  })
})
