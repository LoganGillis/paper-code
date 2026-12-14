import { describe, expect, it } from 'vitest'
import type { FolderNode, PageSummary, PageType, SpaceTree } from '@shared/api'
import { pagePool, pageSpecs, quoteSpec, sourcePage, specTypes } from '@/lib/page-specs'

function summary(
  id: string,
  title: string,
  type: PageType,
  folderId: string | null = null
): PageSummary {
  return {
    id,
    title,
    type,
    folderId,
    icon: 'FileText',
    iconColor: 'slate',
    sortOrder: 0,
    archived: false,
    deletedAt: null,
    locked: false,
    spellcheck: true,
    updatedAt: ''
  } as PageSummary
}

function folder(id: string, name: string, pages: PageSummary[]): FolderNode {
  return {
    id,
    name,
    parentId: null,
    sortOrder: 0,
    icon: 'Folder',
    iconColor: 'slate',
    folders: [],
    pages
  }
}

function tree(
  id: string,
  name: string,
  pages: PageSummary[],
  folders: FolderNode[] = []
): SpaceTree {
  return {
    space: {
      id,
      name,
      icon: 'Box',
      iconColor: 'slate',
      secretsExposed: false,
      createdAt: '',
      updatedAt: ''
    },
    folders,
    pages,
    archivedPages: [],
    trashedPages: []
  } as SpaceTree
}

const trees = {
  a: tree(
    'a',
    'Home',
    [
      summary('script', 'report', 'javascript'),
      summary('orders', 'Orders', 'csv'),
      summary('dj', 'Data', 'json'),
      summary('dc', 'Data', 'csv')
    ],
    [
      folder('x', 'X', [summary('x-log', 'Log', 'csv', 'x')]),
      folder('y', 'Y', [summary('y-log', 'Log', 'csv', 'y')])
    ]
  ),
  b: tree('b', 'Work', [
    summary('b-orders', 'Orders', 'csv'),
    summary('leads', "Bob's leads", 'csv')
  ])
}

describe('pageSpecs', () => {
  const pool = pagePool(trees)
  const from = sourcePage(pool, 'script', 'a')

  it('completes same-space titles bare and other spaces with the space name', () => {
    const specs = pageSpecs(pool, from)
    expect(specs.csv).toContain('Orders')
    expect(specs.csv).toContain('Work/Orders')
    expect(specs.csv).toContain("Work/Bob's leads")
  })

  it('uses the full path when a title repeats in the space', () => {
    const specs = pageSpecs(pool, from)
    expect(specs.csv).toContain('Home/X/Log')
    expect(specs.csv).toContain('Home/Y/Log')
  })

  it('adds the extension when only the type tells pages apart', () => {
    const specs = pageSpecs(pool, from)
    expect(specs.csv).toContain('Data')
    expect(specs.json).toContain('Data')
    expect(specs.imports.map((item) => item.spec)).toEqual(
      expect.arrayContaining(['Data.csv', 'Data.json'])
    )
  })

  it('prefers the bare title for the one in the script’s own folder', () => {
    const inX = sourcePage(pool, 'new', 'a', 'x')
    const specs = pageSpecs(pool, inX)
    expect(specs.csv).toContain('Log')
    expect(specs.csv).toContain('Home/Y/Log')
  })
})

describe('specTypes', () => {
  it('reads the call around a string', () => {
    const source = 'const t = $csv("Orders")\nconst j = $json(\'Data\')\nimport x from "Data"'
    expect(specTypes(source, source.indexOf('Orders') + 2)).toEqual(['csv'])
    expect(specTypes(source, source.indexOf("'Data'"))).toEqual(['json'])
    expect(specTypes(source, source.lastIndexOf('Data'))).toBeUndefined()
  })
})

describe('quoteSpec', () => {
  it('escapes the quote that wraps the literal', () => {
    expect(quoteSpec("Bob's leads", "'")).toBe("Bob\\'s leads")
    expect(quoteSpec("Bob's leads", '"')).toBe("Bob's leads")
    expect(quoteSpec('a\\b', '"')).toBe('a\\\\b')
  })
})
