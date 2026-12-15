import type { FolderNode, SpaceTree, TabRef } from '@shared/api'
import { displayTitle } from '@shared/titles'
import { isDeskPageId } from '@/lib/desk'
import type { PageHit } from '@/lib/pages'

/** A leading ">" asks for commands only, as in a code editor's palette. */
export function parsePaletteQuery(query: string): { commandsOnly: boolean; text: string } {
  const trimmed = query.trimStart()
  if (trimmed.startsWith('>')) return { commandsOnly: true, text: trimmed.slice(1).trim() }
  return { commandsOnly: false, text: query.trim() }
}

function words(text: string): string[] {
  return text.toLowerCase().split(/\s+/).filter(Boolean)
}

/**
 * How well `query` matches a name, higher is better, or 0 for no match. Every word must be in
 * the name or in `extra`; words at the start of the name, then of a word in it, rank first.
 */
export function matchScore(query: string, name: string, extra = ''): number {
  const parts = words(query)
  if (parts.length === 0) return 1
  const lower = name.toLowerCase()
  const rest = extra.toLowerCase()
  let score = 0
  for (const part of parts) {
    const at = lower.indexOf(part)
    if (at === 0) score += 8
    else if (at > 0 && /[\s/_\-.]/.test(lower[at - 1])) score += 6
    else if (at > 0) score += 4
    else if (rest.includes(part)) score += 1
    else return 0
  }
  if (lower === query.trim().toLowerCase()) score += 10
  return score
}

/** Page ids most recently opened first, with `id` moved to the front; at most `max`. */
export function pushRecent(list: readonly string[], id: string, max = 30): string[] {
  return [id, ...list.filter((item) => item !== id)].slice(0, max)
}

export type RankedPage = PageHit & { path: string }

/** Every page in the tree with where it lives ("Workshop / Data"), in one walk. */
export function paletteHits(trees: Record<string, SpaceTree>): RankedPage[] {
  const out: RankedPage[] = []
  for (const tree of Object.values(trees)) {
    const base = { spaceId: tree.space.id, spaceName: tree.space.name }
    for (const page of tree.pages) out.push({ ...base, page, path: tree.space.name })
    const walk = (folders: FolderNode[], trail: string): void => {
      for (const folder of folders) {
        const path = `${trail} / ${folder.name}`
        for (const page of folder.pages) out.push({ ...base, page, path })
        walk(folder.folders, path)
      }
    }
    walk(tree.folders, tree.space.name)
  }
  return out
}

export type FolderHit = {
  id: string
  name: string
  path: string
  spaceId: string
  icon: FolderNode['icon']
  iconColor: FolderNode['iconColor']
}

export function folderHits(trees: Record<string, SpaceTree>): FolderHit[] {
  const out: FolderHit[] = []
  for (const tree of Object.values(trees)) {
    const walk = (folders: FolderNode[], trail: string): void => {
      for (const folder of folders) {
        out.push({
          id: folder.id,
          name: folder.name,
          path: trail,
          spaceId: tree.space.id,
          icon: folder.icon,
          iconColor: folder.iconColor
        })
        walk(folder.folders, `${trail} / ${folder.name}`)
      }
    }
    walk(tree.folders, tree.space.name)
  }
  return out
}

/**
 * Pages for the palette. With no query: recently opened, then open tabs, then recently edited.
 * With one: best match first, then recent, then the shorter name. Archived and trashed pages are not in
 * `hits`. At most `limit` come back, so thousands of pages stay fast to show.
 */
export function rankPages(
  hits: RankedPage[],
  query: string,
  recent: readonly string[],
  limit = 50
): RankedPage[] {
  const recency = new Map(recent.map((id, index) => [id, recent.length - index]))
  if (!query.trim()) {
    return [...hits]
      .sort((a, b) => {
        const byRecent = (recency.get(b.page.id) ?? 0) - (recency.get(a.page.id) ?? 0)
        return byRecent || b.page.updatedAt.localeCompare(a.page.updatedAt)
      })
      .slice(0, limit)
  }
  const scored: Array<{ hit: RankedPage; score: number }> = []
  for (const hit of hits) {
    const score = matchScore(query, displayTitle(hit.page.title), `${hit.path} ${hit.page.type}`)
    if (score > 0) scored.push({ hit, score })
  }
  scored.sort(
    (a, b) =>
      b.score - a.score ||
      (recency.get(b.hit.page.id) ?? 0) - (recency.get(a.hit.page.id) ?? 0) ||
      a.hit.page.title.length - b.hit.page.title.length ||
      displayTitle(a.hit.page.title).localeCompare(displayTitle(b.hit.page.title))
  )
  return scored.slice(0, limit).map((item) => item.hit)
}

export type PaletteCommand = { id: string; label: string; keywords?: string }

/** Commands that match, best first; all of them, in order, with no query. */
export function rankCommands<T extends PaletteCommand>(commands: T[], query: string): T[] {
  if (!query.trim()) return commands
  return commands
    .map((command, index) => ({
      command,
      index,
      score: matchScore(query, command.label, command.keywords)
    }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((item) => item.command)
}

export type TabCloseKind = 'others' | 'right' | 'all'

/**
 * The tabs "Close others", "Close to the right", or "Close all" closes, counted from `pageId`.
 * The desk and pinned tabs stay.
 */
export function tabsToClose(
  tabs: readonly TabRef[],
  pageId: string,
  kind: TabCloseKind,
  pinned: readonly string[]
): string[] {
  const user = tabs.filter((tab) => !isDeskPageId(tab.pageId))
  const index = user.findIndex((tab) => tab.pageId === pageId)
  const closing =
    kind === 'all'
      ? user
      : kind === 'others'
        ? user.filter((tab) => tab.pageId !== pageId)
        : index < 0
          ? []
          : user.slice(index + 1)
  return closing.map((tab) => tab.pageId).filter((id) => !pinned.includes(id))
}
