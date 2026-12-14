import { describe, expect, it } from 'vitest'
import { capturePage } from './desk'
import { PAGE_TITLE_MAX } from './pages'

describe('capturePage', () => {
  it('uses a short line as the title and leaves the body to the default', () => {
    expect(capturePage('  Call the plumber  ')).toEqual({ title: 'Call the plumber' })
  })

  it('keeps a long line whole in the body and shortens the title at a word', () => {
    const line = `${'word '.repeat(40)}end`
    const { title, content } = capturePage(line)
    expect(title.length).toBeLessThanOrEqual(PAGE_TITLE_MAX)
    expect(title.endsWith('word…')).toBe(true)
    expect(JSON.parse(content ?? '')).toEqual({
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: line }] }]
    })
  })

  it('does not split a surrogate pair', () => {
    const { title } = capturePage(`${'x'.repeat(PAGE_TITLE_MAX - 2)}😀😀😀`)
    expect(title.length).toBeLessThanOrEqual(PAGE_TITLE_MAX)
    expect(title).not.toMatch(/[\uD800-\uDBFF]…$/)
  })
})
