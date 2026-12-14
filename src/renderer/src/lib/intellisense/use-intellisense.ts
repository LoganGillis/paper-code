import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import type { Extension } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import type { Page, SpaceTree } from '@shared/api'
import { buildGuideDataPages, isGuidePageId } from '@shared/guide-data'
import { pagePool, sourcePage, type PagePool } from '@/lib/page-specs'
import {
  createHost,
  createPaperIntellisense,
  updateHost,
  type IntellisenseHost
} from '@/lib/paper-completions'
import { api } from '@/lib/rpc'
import { runSourceFor } from '@/lib/run-drafts'
import { useWorkspace } from '@/lib/workspace'
import { buildEnv } from './env'
import { PageDataStore } from './page-data'

/** One store for every editor in the window, so a page is read once. */
const store = new PageDataStore((id) => api.pages.get({ id }))

const pools = new WeakMap<Record<string, SpaceTree>, PagePool>()

function poolFor(trees: Record<string, SpaceTree>): PagePool {
  let pool = pools.get(trees)
  if (!pool) {
    pool = pagePool(trees)
    pools.set(trees, pool)
  }
  return pool
}

type SecretNames = { names: string[] | null; at: number; pending: Promise<void> | null }
const secretNames = new Map<string, SecretNames>()
const secretListeners = new Set<() => void>()
const SECRETS_FRESH_MS = 3000

/**
 * The secret names a run in the first space would see: its own, then those of spaces that
 * expose theirs. Names only; values never reach the renderer.
 */
function loadSecretNames(key: string, spaceIds: string[]): void {
  const entry = secretNames.get(key) ?? { names: null, at: 0, pending: null }
  secretNames.set(key, entry)
  if (entry.pending || Date.now() - entry.at < SECRETS_FRESH_MS) return
  entry.pending = Promise.all(spaceIds.map((spaceId) => api.secrets.list({ spaceId })))
    .then((lists) => {
      const names = [...new Set(lists.flat().map((secret) => secret.key))]
      const changed = JSON.stringify(names) !== JSON.stringify(entry.names)
      entry.names = names
      if (changed) for (const listener of [...secretListeners]) listener()
    })
    .catch(() => undefined)
    .finally(() => {
      entry.at = Date.now()
      entry.pending = null
    })
}

let versions = 0

/**
 * Wires a script editor to the workspace: which pages exist, what they hold, and which secrets
 * the space has. Returns stable extensions plus the pool and page that names resolve from.
 */
export function useIntellisense(input: {
  pageId: string
  spaceId: string
  folderId: string | null
  typescript: boolean
  enabled: boolean
  view: EditorView | null
}): { extensions: Extension[]; pool: PagePool; from: Page } {
  const { pageId, spaceId, folderId, typescript, enabled, view } = input
  const { trees, pagesById } = useWorkspace()
  const [host] = useState<IntellisenseHost>(() => createHost(typescript))
  const extensions = useMemo(() => (enabled ? createPaperIntellisense(host) : []), [enabled, host])

  const pool = useMemo(() => {
    const base = poolFor(trees)
    if (!isGuidePageId(pageId)) return base
    // The Guide's examples load its own hidden sample tables.
    return { ...base, pages: [...base.pages, ...buildGuideDataPages(spaceId)] }
  }, [pageId, spaceId, trees])
  const from = useMemo(
    () => sourcePage(pool, pageId, spaceId, folderId),
    [folderId, pageId, pool, spaceId]
  )

  // Text this window already holds is fresher than the database and costs no round trip.
  useEffect(() => {
    if (!enabled) return
    for (const page of Object.values(pagesById)) {
      if (page.type === 'markdown') continue
      store.offer(page.id, page.type, runSourceFor(page.id, page.content), page.updatedAt)
    }
    if (isGuidePageId(pageId)) {
      for (const page of buildGuideDataPages(spaceId)) {
        store.offer(page.id, page.type, page.content, page.updatedAt)
      }
    }
  }, [enabled, pageId, pagesById, spaceId])

  const exposed = Object.values(trees)
    .filter((tree) => tree.space.id !== spaceId && tree.space.secretsExposed)
    .map((tree) => tree.space.id)
    .join('\n')
  const secretsKey = `${spaceId}\n${exposed}`
  const secrets = useSyncExternalStore(
    (listener) => {
      secretListeners.add(listener)
      return () => secretListeners.delete(listener)
    },
    () => secretNames.get(secretsKey)?.names ?? null
  )
  useEffect(() => {
    if (!enabled || !spaceId) return
    const refresh = (): void => loadSecretNames(secretsKey, secretsKey.split('\n').filter(Boolean))
    refresh()
    // Secrets are edited in a dialog; coming back to the editor picks up the change.
    const dom = view?.dom
    dom?.addEventListener('focusin', refresh)
    return () => dom?.removeEventListener('focusin', refresh)
  }, [enabled, secretsKey, spaceId, view])

  const dataVersion = useSyncExternalStore(
    (listener) => store.subscribe(listener),
    () => store.version
  )
  const ready = Boolean(trees[spaceId])

  useEffect(() => {
    if (!enabled) return
    versions += 1
    const env = buildEnv({ pool, from, store, secrets, ready, version: versions })
    updateHost(host, env, typescript, view)
    // `dataVersion` is a dependency so a page that finished loading rebuilds the environment.
  }, [dataVersion, enabled, from, host, pool, ready, secrets, typescript, view])

  return { extensions, pool, from }
}
