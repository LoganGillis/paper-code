import type { Page, PageSummary, SpaceTree } from '@shared/api'
import { fullPageSpec, pageLoadOptions } from '@shared/helpers/csv'
import { importName } from '@/lib/intellisense/complete'
import { pagePool, pageSpec, sourcePage, type PagePool } from '@/lib/page-specs'

type Ref = Pick<PageSummary, 'id' | 'title' | 'type' | 'folderId'> & { spaceId: string }

function asPage(page: Ref, pool: PagePool): Page {
  return (
    pool.pages.find((item) => item.id === page.id) ?? {
      ...sourcePage(pool, page.id, page.spaceId, page.folderId),
      title: page.title,
      type: page.type
    }
  )
}

/** The `Space/Folder/Title` path a script anywhere can use to reach this page. */
export function pagePath(page: Ref, trees: Record<string, SpaceTree>): string {
  const pool = pagePool(trees)
  return fullPageSpec(asPage(page, pool), pool.spaces, pool.folders)
}

/** The `Space/Folder` path of a folder, as it starts a page path. */
export function folderPath(
  folderId: string,
  spaceId: string,
  trees: Record<string, SpaceTree>
): string {
  const pool = pagePool(trees)
  const names: string[] = []
  const seen = new Set<string>()
  let current = pool.folders.find((folder) => folder.id === folderId)
  while (current && !seen.has(current.id)) {
    seen.add(current.id)
    names.unshift(current.name)
    const parent = current.parentId
    current = parent ? pool.folders.find((folder) => folder.id === parent) : undefined
  }
  const space = pool.spaces.find((item) => item.id === spaceId)?.name ?? ''
  return [space, ...names].join('/')
}

/**
 * The line a script in the same space writes to load this page: `import` for a script,
 * `$csv` for a table, `$json` for JSON. Null for a page scripts cannot load.
 */
export function importLine(page: Ref, trees: Record<string, SpaceTree>): string | null {
  if (page.type === 'markdown') return null
  const pool = pagePool(trees)
  const target = asPage(page, pool)
  const from = sourcePage(pool, '', page.spaceId, null)
  const kind = page.type === 'csv' ? 'csv' : page.type === 'json' ? 'json' : 'module'
  const spec = JSON.stringify(pageSpec(target, from, pool, pageLoadOptions(kind, '').types))
  const name = importName(page.title, () => false)
  if (kind === 'csv') return `const ${name} = $csv(${spec})`
  if (kind === 'json') return `const ${name} = $json(${spec})`
  return `import ${name} from ${spec}`
}
