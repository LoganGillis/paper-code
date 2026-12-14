import type { FolderNode, PageType, SpaceTree } from '@shared/api'
import { parseCsv } from '@shared/csv'
import { jsonErrorAt } from '@shared/json-text'
import { docToPlainText } from '@shared/page-formats'

export type PageFact = { label: string; value: string }

/** The full name of a page type, for menus and the info panel. */
export const PAGE_TYPE_NAMES: Record<PageType, string> = {
  markdown: 'Markdown',
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  csv: 'CSV',
  json: 'JSON'
}

/** A whole number with thousands separators: 12,480. */
export function groupDigits(value: number): string {
  return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

/** "1 row", "2 rows", "1,204 rows". */
export function countOf(value: number, one: string, many = `${one}s`): string {
  return `${groupDigits(value)} ${value === 1 ? one : many}`
}

/** A size people read: "812 bytes", "1.2 KB", "3.4 MB". */
export function byteSize(bytes: number): string {
  if (bytes < 1024) return countOf(bytes, 'byte')
  const kb = bytes / 1024
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`
  const mb = kb / 1024
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`
}

function lineCount(content: string): number {
  if (!content) return 0
  return content.replace(/\r?\n$/, '').split('\n').length
}

function jsonShape(content: string): string {
  if (!content.trim()) return 'Empty'
  if (jsonErrorAt(content)) return 'Not valid JSON'
  const value = JSON.parse(content) as unknown
  if (Array.isArray(value)) return `List of ${countOf(value.length, 'item')}`
  if (value && typeof value === 'object') {
    return `Object with ${countOf(Object.keys(value).length, 'key')}`
  }
  return value === null ? 'null' : `A ${typeof value}`
}

/** The size facts that fit a page's type: words, rows and columns, keys, lines. */
export function contentFacts(type: PageType, content: string): PageFact[] {
  if (type === 'markdown') {
    const text = docToPlainText(content, { listMarkers: false })
    const words = text.split(/\s+/).filter(Boolean).length
    const characters = [...text.replace(/\n/g, '')].length
    return [
      { label: 'Words', value: groupDigits(words) },
      { label: 'Characters', value: groupDigits(characters) }
    ]
  }
  const size = { label: 'Size', value: byteSize(new TextEncoder().encode(content).length) }
  if (type === 'csv') {
    const grid = parseCsv(content)
    const rows = Math.max(0, grid.length - 1)
    const columns = grid[0]?.length ?? 0
    return [
      { label: 'Table', value: `${countOf(rows, 'row')} × ${countOf(columns, 'column')}` },
      size
    ]
  }
  const lines = { label: 'Lines', value: groupDigits(lineCount(content)) }
  if (type === 'json') return [{ label: 'Holds', value: jsonShape(content) }, lines, size]
  return [lines, { label: 'Characters', value: groupDigits([...content].length) }, size]
}

/** Where a page lives: the space's name, then each folder down to its own. */
export function pageLocation(
  page: { spaceId: string; folderId: string | null },
  trees: Record<string, SpaceTree>
): string[] {
  const tree = trees[page.spaceId]
  if (!tree) return []
  const find = (folders: FolderNode[], trail: string[]): string[] | null => {
    for (const folder of folders) {
      const next = [...trail, folder.name]
      if (folder.id === page.folderId) return next
      const nested = find(folder.folders, next)
      if (nested) return nested
    }
    return null
  }
  return [tree.space.name, ...(page.folderId ? (find(tree.folders, []) ?? []) : [])]
}
