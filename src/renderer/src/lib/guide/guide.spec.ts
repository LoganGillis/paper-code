import { describe, expect, it } from 'vitest'
import {
  GUIDE_ORDERS_ID,
  GUIDE_PAGE_ID,
  GUIDE_PRODUCTS_ID,
  guidePageId,
  guidePagePath,
  isGuideDataPageId,
  isGuidePageId
} from '@shared/guide-data'
import { buildGuideDoc, buildGuidePage } from '@/lib/guide'
import { GUIDE_CONTENT } from '@/lib/guide/content'
import {
  GUIDE_ENTRIES,
  GUIDE_TREE,
  guideEntry,
  guideLongTitle,
  guideNeighbors,
  guidePageSummary,
  guideParent,
  guideTrail
} from '@/lib/guide/nav'
import { docProblem } from '@/lib/markdown-doc'
import { paperDocSchema } from '@/lib/testing/doc-schema'
import { isBlockPageId, parseBlockPageId, blockPageId } from '@/lib/run-block'

type Node = { type: string; attrs?: Record<string, unknown>; content?: Node[]; text?: string }

function walk(node: Node, visit: (node: Node) => void): void {
  visit(node)
  for (const child of node.content ?? []) walk(child, visit)
}

describe('Guide ids', () => {
  it('tells Guide pages from the sample tables', () => {
    expect(isGuidePageId(GUIDE_PAGE_ID)).toBe(true)
    expect(isGuidePageId('paper:guide/helpers/dates')).toBe(true)
    expect(isGuidePageId(GUIDE_ORDERS_ID)).toBe(false)
    expect(isGuidePageId(GUIDE_PRODUCTS_ID)).toBe(false)
    expect(isGuideDataPageId('paper:guide/helpers')).toBe(false)
    expect(isGuidePageId('paper:guides')).toBe(false)
    expect(isGuidePageId('paper:guide/')).toBe(false)
    expect(isGuidePageId('paper:guide//x')).toBe(false)
    expect(isGuidePageId('paper:guide/Dates')).toBe(false)
    expect(isGuidePageId('paper:guide/../x')).toBe(false)
    expect(isGuidePageId('paper:desk')).toBe(false)
  })

  it('round-trips paths', () => {
    expect(guidePagePath(GUIDE_PAGE_ID)).toBe('')
    expect(guidePagePath('paper:guide/helpers/dates')).toBe('helpers/dates')
    expect(guidePagePath(GUIDE_ORDERS_ID)).toBeNull()
    expect(guidePageId('')).toBe(GUIDE_PAGE_ID)
    expect(guidePageId('tables/charts')).toBe('paper:guide/tables/charts')
  })

  it('keeps a Guide page id whole inside a block page id', () => {
    const id = blockPageId('paper:guide/helpers/dates', 'guide-today')
    expect(isBlockPageId(id)).toBe(true)
    expect(parseBlockPageId(id)).toEqual({
      pageId: 'paper:guide/helpers/dates',
      blockId: 'guide-today'
    })
  })
})

describe('Guide navigation', () => {
  it('lists home first and every page once, in reading order', () => {
    expect(GUIDE_ENTRIES[0]).toBe(GUIDE_TREE)
    const ids = GUIDE_ENTRIES.map((entry) => entry.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids.indexOf('paper:guide/helpers')).toBeLessThan(
      ids.indexOf('paper:guide/helpers/dates')
    )
    for (const entry of GUIDE_ENTRIES) {
      expect(isGuidePageId(entry.id)).toBe(true)
      expect(guideEntry(entry.id)).toBe(entry)
      expect(entry.blurb.length).toBeGreaterThan(0)
    }
  })

  it('has content for every page and a page for every content', () => {
    expect(Object.keys(GUIDE_CONTENT).sort()).toEqual(GUIDE_ENTRIES.map((e) => e.path).sort())
  })

  it('builds breadcrumbs from home down', () => {
    expect(guideTrail('paper:guide/helpers/dates').map((entry) => entry.title)).toEqual([
      'Guide',
      '$ helpers',
      'Dates'
    ])
    expect(guideTrail(GUIDE_PAGE_ID)).toEqual([GUIDE_TREE])
    expect(guideTrail('paper:guide/nope')).toEqual([])
    expect(guideParent('paper:guide/start')).toBe(GUIDE_TREE)
    expect(guideParent(GUIDE_PAGE_ID)).toBeUndefined()
  })

  it('steps through pages in order with previous and next', () => {
    expect(guideNeighbors(GUIDE_PAGE_ID).prev).toBeUndefined()
    expect(guideNeighbors(GUIDE_PAGE_ID).next?.id).toBe('paper:guide/start')
    expect(guideNeighbors('paper:guide/helpers').next?.id).toBe('paper:guide/helpers/dates')
    expect(guideNeighbors('paper:guide/helpers/dates').prev?.id).toBe('paper:guide/helpers')
    const last = GUIDE_ENTRIES[GUIDE_ENTRIES.length - 1]
    expect(guideNeighbors(last.id).next).toBeUndefined()
    expect(guideNeighbors('paper:guide/nope')).toEqual({})
  })

  it('names twin titles by their section', () => {
    expect(guideLongTitle('paper:guide/tables')).toBe('Tables')
    expect(guideLongTitle('paper:guide/helpers/tables')).toBe('$ helpers: Tables')
    expect(guideLongTitle(GUIDE_PAGE_ID)).toBe('Guide')
    expect(guidePageSummary('paper:guide/helpers/dates')).toMatchObject({
      title: 'Dates',
      locked: true,
      type: 'markdown'
    })
    expect(guidePageSummary(GUIDE_ORDERS_ID)).toBeUndefined()
  })
})

describe('Guide pages', () => {
  const schema = paperDocSchema()
  const known = new Set(GUIDE_ENTRIES.map((entry) => entry.id))

  for (const entry of GUIDE_ENTRIES) {
    it(`builds "${entry.path || 'home'}" as a valid, read-only doc`, () => {
      const built = buildGuideDoc(entry.id)
      expect(docProblem(schema, built)).toBeNull()
      expect(() => schema.nodeFromJSON(built).check()).not.toThrow()

      const blockIds: string[] = []
      walk(built as unknown as Node, (node) => {
        if (node.type === 'runnableCode') {
          blockIds.push(String(node.attrs?.blockId ?? ''))
          expect(node.content?.[0]?.text ?? '').not.toBe('')
        }
        if (node.type === 'pageLink') expect(known.has(String(node.attrs?.pageId))).toBe(true)
        if (node.type === 'csvEmbed' || node.type === 'chartEmbed') {
          expect(isGuideDataPageId(String(node.attrs?.pageId))).toBe(true)
        }
        if (node.type === 'chartEmbed') {
          // A read-only embed cannot fill in its own axes.
          expect(node.attrs?.x).not.toBe('')
          expect(node.attrs?.y).not.toBe('')
        }
      })
      expect(blockIds.every((id) => id.startsWith('guide-'))).toBe(true)
      expect(new Set(blockIds).size).toBe(blockIds.length)

      const page = buildGuidePage('ws', entry.id)
      expect(page).toMatchObject({ id: entry.id, locked: true, type: 'markdown', spaceId: 'ws' })
      expect(page.content).toBe(JSON.stringify(built))
    })
  }

  it('refuses ids that are not Guide pages', () => {
    expect(() => buildGuidePage('ws', 'paper:guide/nope')).toThrow()
    expect(() => buildGuidePage('ws', GUIDE_ORDERS_ID)).toThrow()
  })
})
