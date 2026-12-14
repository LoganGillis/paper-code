import type { Page, PageType } from '@shared/api'
import {
  AmbiguousPageError,
  fullPageSpec,
  pageLoadOptions,
  requirePage,
  type FolderRef
} from '@shared/helpers/csv'
import { pageSpec, type PagePool } from '@/lib/page-specs'
import type { Env, PageOption, PageRef, Resolution, SpecMode } from './infer'
import type { PageDataStore } from './page-data'

export type EnvInput = {
  pool: PagePool
  /** The page the script runs as. */
  from: Page
  store: PageDataStore
  secrets: string[] | null
  /** False until the page list has loaded; nothing is reported missing before then. */
  ready: boolean
  version: number
}

function folderPath(folderId: string | null, folders: Map<string, FolderRef>): string[] {
  const chain: string[] = []
  const seen = new Set<string>()
  let current = folderId ? folders.get(folderId) : undefined
  while (current && !seen.has(current.id)) {
    seen.add(current.id)
    chain.unshift(current.name)
    current = current.parentId ? folders.get(current.parentId) : undefined
  }
  return chain
}

/** Page lookups for one script, with the run-time resolver and its messages. */
export function buildEnv(input: EnvInput): Env {
  const { pool, from, store } = input
  const folders = new Map(pool.folders.map((folder) => [folder.id, folder]))
  const spaces = new Map(pool.spaces.map((space) => [space.id, space.name]))
  const byId = new Map(pool.pages.map((page) => [page.id, page]))
  const resolved = new Map<string, Resolution>()
  const listed = new Map<SpecMode, PageOption[]>()

  const refOf = (page: Page): PageRef => ({
    id: page.id,
    title: page.title,
    type: page.type,
    where: [spaces.get(page.spaceId) ?? '', ...folderPath(page.folderId, folders)].join('/')
  })

  const find = (spec: string, mode: SpecMode, source: Page): Resolution => {
    if (!input.ready) return { status: 'unknown' }
    try {
      const page = requirePage(spec, source, pool.pages, pool.spaces, {
        ...pageLoadOptions(mode, spec),
        folders: pool.folders
      })
      return { status: 'ok', page: refOf(page), data: store.get(page.id, page.updatedAt) }
    } catch (cause) {
      return {
        status: cause instanceof AmbiguousPageError ? 'ambiguous' : 'missing',
        message: cause instanceof Error ? cause.message : `Cannot find "${spec}"`
      }
    }
  }

  const reaches = (spec: string, page: Page, types: readonly PageType[]): boolean => {
    try {
      const hit = requirePage(spec, from, pool.pages, pool.spaces, {
        types,
        folders: pool.folders,
        label: '',
        missing: ''
      })
      return hit.id === page.id
    } catch {
      return false
    }
  }

  return {
    version: input.version,
    pageId: from.id,
    secrets: input.secrets,
    resolve(spec, mode, fromPageId) {
      const key = `${mode}\n${fromPageId}\n${spec}`
      const known = resolved.get(key)
      // A page that was still loading is asked for again.
      if (known && !(known.status === 'ok' && !known.data)) return known
      const source = fromPageId === from.id ? from : (byId.get(fromPageId) ?? from)
      const next = find(spec, mode, source)
      resolved.set(key, next)
      return next
    },
    options(mode) {
      const known = listed.get(mode)
      if (known) return known
      const types = pageLoadOptions(mode, '').types
      const list = pool.pages
        .filter((page) => types.includes(page.type) && page.id !== from.id && !page.archived)
        .sort(
          (a, b) =>
            Number(b.spaceId === from.spaceId) - Number(a.spaceId === from.spaceId) ||
            a.title.localeCompare(b.title)
        )
        .map((page): PageOption => {
          const spec = pageSpec(page, from, pool, types)
          const space = spaces.get(page.spaceId) ?? ''
          let paths: string[] | null = null
          return {
            spec,
            paths: () => {
              if (paths) return paths
              const short = `${space}/${page.title}`
              const full = fullPageSpec(page, pool.spaces, pool.folders)
              // `Space//Title` only when the shorter form does not reach the page.
              const tries = page.folderId || !reaches(short, page, types) ? [short, full] : [short]
              paths = [...new Set(tries)].filter(
                (path) => path !== spec && reaches(path, page, types)
              )
              return paths
            },
            page: refOf(page),
            near: page.spaceId === from.spaceId,
            load: () => store.load(page.id, page.updatedAt)
          }
        })
      listed.set(mode, list)
      return list
    }
  }
}
