import { describe, expect, it } from 'vitest'
import type { Page } from '@shared/api'
import { GUIDE_PAGE_ID } from '@shared/guide-data'
import { blockText, buildBlockPage, findRunBlock, writeRunBlock } from '@/lib/run-block'

function runBlock(blockId: string, text: string): object {
  return {
    type: 'runnableCode',
    attrs: { language: 'javascript', blockId },
    content: [{ type: 'text', text }]
  }
}

function page(patch: Partial<Page> = {}): Page {
  return {
    id: 'p1',
    spaceId: 's1',
    folderId: null,
    title: 'Notes',
    type: 'markdown',
    content: '',
    description: '',
    icon: 'FileText',
    iconColor: 'slate',
    sortOrder: 0,
    archived: false,
    deletedAt: null,
    locked: false,
    spellcheck: true,
    createdAt: '',
    updatedAt: '',
    ...patch
  }
}

describe('writeRunBlock', () => {
  it('writes only the first block that has the id', () => {
    const content = JSON.stringify({
      type: 'doc',
      content: [runBlock('b1', 'first'), { type: 'paragraph' }, runBlock('b1', 'second')]
    })
    const next = writeRunBlock(content, 'b1', { source: 'edited' })
    const blocks = JSON.parse(next ?? '{}').content.filter(
      (node: { type: string }) => node.type === 'runnableCode'
    )
    expect(
      blocks.map((node: { content: Array<{ text: string }> }) => node.content[0].text)
    ).toEqual(['edited', 'second'])
    expect(blockText(findRunBlock(content, 'b1') ?? {})).toBe('first')
  })

  it('returns null when no block has the id', () => {
    const content = JSON.stringify({ type: 'doc', content: [runBlock('b1', 'x')] })
    expect(writeRunBlock(content, 'nope', { source: 'y' })).toBeNull()
  })
})

describe('buildBlockPage', () => {
  it('is locked when its page is locked', () => {
    expect(buildBlockPage(page({ locked: true }), 'b1', 'javascript', 'x').locked).toBe(true)
    expect(buildBlockPage(page(), 'b1', 'javascript', 'x').locked).toBe(false)
  })

  it('is locked for blocks in the Guide', () => {
    expect(buildBlockPage(page({ id: GUIDE_PAGE_ID }), 'b1', 'typescript', 'x').locked).toBe(true)
  })
})
