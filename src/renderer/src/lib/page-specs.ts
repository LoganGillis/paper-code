import type { FolderNode, Page, PageSummary, PageType, SpaceTree } from '@shared/api'
import { fullPageSpec, resolvePage, type FolderRef, type SpaceRef } from '@shared/helpers/csv'
import { PAGE_TYPES } from '@shared/page-types'

export type PagePool = { pages: Page[]; spaces: SpaceRef[]; folders: FolderRef[] }

export type PageSpecs = {
  /** Specs that `$csv("…")` resolves, one per CSV page. */
  csv: string[]
  /** Specs that `$json("…")` resolves, one per JSON page. */
  json: string[]
  /** Specs that `import … from "…"` resolves, for CSV and JSON pages. */
  imports: Array<{ spec: string; kind: 'CSV' | 'JSON' }>
}

/** Every live page and folder in `trees`, shaped for `resolvePage`. */
export function pagePool(trees: Record<string, SpaceTree>): PagePool {
  const pool: PagePool = { pages: [], spaces: [], folders: [] }
  for (const tree of Object.values(trees)) {
    const spaceId = tree.space.id
    pool.spaces.push({ id: spaceId, name: tree.space.name })
    const add = (page: PageSummary): void => {
      pool.pages.push({ ...page, spaceId, content: '', description: '', createdAt: '' })
    }
    const walk = (folders: FolderNode[]): void => {
      for (const folder of folders) {
        pool.folders.push({ id: folder.id, name: folder.name, parentId: folder.parentId, spaceId })
        folder.pages.forEach(add)
        walk(folder.folders)
      }
    }
    tree.pages.forEach(add)
    walk(tree.folders)
  }
  return pool
}

/** The page a script runs as: from the pool when saved, else a stand-in in `spaceId`. */
export function sourcePage(
  pool: PagePool,
  pageId: string,
  spaceId: string,
  folderId: string | null = null
): Page {
  const saved = pool.pages.find((page) => page.id === pageId)
  if (saved) return saved
  return {
    id: pageId,
    spaceId,
    folderId,
    title: '',
    type: 'javascript',
    content: '',
    description: '',
    icon: 'FileCode',
    iconColor: 'slate',
    sortOrder: 0,
    archived: false,
    deletedAt: null,
    locked: false,
    spellcheck: false,
    createdAt: '',
    updatedAt: ''
  }
}

function resolvesTo(
  spec: string,
  page: Page,
  from: Page,
  pool: PagePool,
  types?: readonly PageType[]
): boolean {
  try {
    const hit = resolvePage(spec, from, pool.pages, pool.spaces, { types, folders: pool.folders })
    return hit?.id === page.id
  } catch {
    return false
  }
}

/**
 * The shortest spec that resolves to `page` from a script on `from`, with the run-time rules: the
 * bare title in the same space, `Space/Title` in another, then the extension or the full path when
 * the title alone is ambiguous.
 */
export function pageSpec(
  page: Page,
  from: Page,
  pool: PagePool,
  types?: readonly PageType[]
): string {
  const space = pool.spaces.find((item) => item.id === page.spaceId)?.name ?? ''
  const near = page.spaceId === from.spaceId ? page.title : `${space}/${page.title}`
  const full = fullPageSpec(page, pool.spaces, pool.folders)
  const extension = PAGE_TYPES[page.type].extension
  const tries = [near, `${near}${extension}`, full, `${full}${extension}`]
  return tries.find((spec) => resolvesTo(spec, page, from, pool, types)) ?? full
}

/** Completion specs for the CSV and JSON pages a script on `from` can load. */
export function pageSpecs(pool: PagePool, from: Page): PageSpecs {
  const pages = pool.pages
    .filter((page) => (page.type === 'csv' || page.type === 'json') && page.id !== from.id)
    .sort(
      (a, b) =>
        Number(b.spaceId === from.spaceId) - Number(a.spaceId === from.spaceId) ||
        a.title.localeCompare(b.title)
    )
  return {
    csv: pages
      .filter((page) => page.type === 'csv')
      .map((page) => pageSpec(page, from, pool, ['csv'])),
    json: pages
      .filter((page) => page.type === 'json')
      .map((page) => pageSpec(page, from, pool, ['json'])),
    imports: pages.map((page) => ({
      spec: pageSpec(page, from, pool),
      kind: page.type === 'csv' ? ('CSV' as const) : ('JSON' as const)
    }))
  }
}

/** The page types a spec at `pos` may load: `$csv("…")` only CSV, `$json("…")` only JSON. */
export function specTypes(source: string, pos: number): PageType[] | undefined {
  const lineStart = source.lastIndexOf('\n', pos - 1) + 1
  const head = source.slice(lineStart, pos + 1)
  if (/\$csv\(\s*['"`][^'"`\n]*['"`]?$/.test(head)) return ['csv']
  if (/\$json\(\s*['"`][^'"`\n]*['"`]?$/.test(head)) return ['json']
  return undefined
}

/** `spec` written inside a string literal that `quote` delimits. */
export function quoteSpec(spec: string, quote: string): string {
  return spec.replace(/\\/g, '\\\\').split(quote).join(`\\${quote}`)
}
