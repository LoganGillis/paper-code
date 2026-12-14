import { describe, expect, it } from 'vitest'
import type { SpaceTree } from '@shared/api'
import { docWordCount, editedAgo, pageCrumbs } from '@/lib/page-meta'
import { coverFor } from '@/lib/page-cover'

describe('docWordCount', () => {
  it('counts words in text, not in attributes or images', () => {
    const doc = JSON.stringify({
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Hello "big" world, it’s 2026' }] },
        { type: 'image', attrs: { src: 'data:image/png;base64,AAAA', alt: 'not counted' } },
        { type: 'codeBlock', content: [{ type: 'text', text: 'let x\nlet y' }] }
      ]
    })
    expect(docWordCount(doc)).toBe(9)
    expect(docWordCount('')).toBe(0)
  })
})

describe('editedAgo', () => {
  const now = new Date('2026-12-14T12:00:00Z')
  it('reads like Notion', () => {
    expect(editedAgo('2026-12-14T11:59:40Z', now)).toBe('just now')
    expect(editedAgo('2026-12-14T11:57:00Z', now)).toBe('3 min ago')
    expect(editedAgo('2026-12-14T09:00:00Z', now)).toBe('3 h ago')
    expect(editedAgo('2026-12-13T10:00:00Z', now)).toBe('yesterday')
    expect(editedAgo('2026-12-10T12:00:00Z', now)).toBe('4 days ago')
    expect(editedAgo('nope', now)).toBe('')
  })
})

describe('pageCrumbs', () => {
  it('lists the space and the folders down to the page', () => {
    const folder = (id: string, folders: unknown[] = []): unknown => ({
      id,
      name: id.toUpperCase(),
      parentId: null,
      sortOrder: 0,
      icon: 'Folder',
      iconColor: 'slate',
      folders,
      pages: []
    })
    const tree = {
      space: { id: 's', name: 'Space' },
      folders: [folder('a', [folder('b')]), folder('c')],
      pages: [],
      archivedPages: [],
      trashedPages: []
    } as unknown as SpaceTree
    expect(pageCrumbs(tree, 'b').map((crumb) => crumb.label)).toEqual(['Space', 'A', 'B'])
    expect(pageCrumbs(tree, null).map((crumb) => crumb.label)).toEqual(['Space'])
    expect(pageCrumbs(undefined, 'b')).toEqual([])
  })
})

describe('coverFor', () => {
  it('knows only palette covers', () => {
    expect(coverFor('sage')?.label).toBe('Sage')
    expect(coverFor('https://example.com/x.png')).toBeNull()
  })
})
