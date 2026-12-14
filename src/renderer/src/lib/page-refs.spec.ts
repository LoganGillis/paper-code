import { describe, expect, it } from 'vitest'
import type { FolderNode, PageSummary, PageType, SpaceTree } from '@shared/api'
import { folderPath, importLine, pagePath } from './page-refs'

function page(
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
    sortOrder: 0,
    archived: false,
    deletedAt: null,
    locked: false,
    spellcheck: true,
    icon: 'FileText',
    iconColor: 'slate',
    updatedAt: ''
  }
}

function folder(
  id: string,
  name: string,
  pages: PageSummary[],
  folders: FolderNode[] = []
): FolderNode {
  return {
    id,
    name,
    parentId: null,
    sortOrder: 0,
    icon: 'Folder',
    iconColor: 'slate',
    pages,
    folders: folders.map((child) => ({ ...child, parentId: id }))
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
      icon: 'BookOpen',
      iconColor: 'slate',
      secretsExposed: false,
      createdAt: '',
      updatedAt: ''
    },
    pages,
    folders,
    archivedPages: [],
    trashedPages: []
  }
}

const orders = page('orders', 'orders', 'csv', 'data')
const oldOrders = page('old', 'orders', 'csv', 'q1')
const settings = page('settings', 'app settings', 'json')
const helper = page('helper', 'date-utils', 'typescript')
const notes = page('notes', 'Notes', 'markdown')
const report = page('report', 'report', 'javascript')
const reportData = page('report-data', 'report', 'csv')

const trees: Record<string, SpaceTree> = {
  S1: tree(
    'S1',
    'Workshop',
    [settings, helper, notes, report, reportData],
    [folder('data', 'Data', [orders], [folder('q1', 'Q1', [oldOrders])])]
  ),
  S2: tree('S2', 'Other', [page('solo', 'solo', 'csv')])
}

const ref = (item: PageSummary, spaceId = 'S1'): PageSummary & { spaceId: string } => ({
  ...item,
  spaceId
})

describe('pagePath', () => {
  it('writes Space/Folder/Title, and Space//Title at the space root', () => {
    expect(pagePath(ref(orders), trees)).toBe('Workshop/Data/orders')
    expect(pagePath(ref(oldOrders), trees)).toBe('Workshop/Data/Q1/orders')
    expect(pagePath(ref(settings), trees)).toBe('Workshop//app settings')
  })

  it('still names a page that is not in the tree, like an archived one', () => {
    expect(pagePath(ref(page('gone', 'gone', 'csv', 'data')), trees)).toBe('Workshop/Data/gone')
  })
})

describe('folderPath', () => {
  it('names the folder from its space down', () => {
    expect(folderPath('q1', 'S1', trees)).toBe('Workshop/Data/Q1')
    expect(folderPath('data', 'S1', trees)).toBe('Workshop/Data')
  })
})

describe('importLine', () => {
  it('loads a table with $csv, JSON with $json, and a script with import', () => {
    expect(importLine(ref(page('solo', 'solo', 'csv'), 'S2'), trees)).toBe(
      'const solo = $csv("solo")'
    )
    expect(importLine(ref(settings), trees)).toBe('const appSettings = $json("app settings")')
    expect(importLine(ref(helper), trees)).toBe('import dateUtils from "date-utils"')
  })

  it('uses the full path when the title alone is ambiguous', () => {
    expect(importLine(ref(orders), trees)).toBe('const orders = $csv("Workshop/Data/orders")')
  })

  it('adds the extension when only the type tells two pages apart', () => {
    expect(importLine(ref(report), trees)).toBe('import report from "report.js"')
    expect(importLine(ref(reportData), trees)).toBe('const report = $csv("report")')
  })

  it('has nothing for a Markdown page', () => {
    expect(importLine(ref(notes), trees)).toBeNull()
  })
})
