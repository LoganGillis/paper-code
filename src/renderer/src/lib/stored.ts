import type { TabRef } from '@shared/api'

function parse(raw: string | null): unknown {
  if (!raw) return null
  try {
    return JSON.parse(raw) as unknown
  } catch {
    return null
  }
}

function asTabRef(value: unknown): TabRef | null {
  if (!value || typeof value !== 'object') return null
  const { pageId, spaceId } = value as Record<string, unknown>
  if (typeof pageId !== 'string' || !pageId || typeof spaceId !== 'string') return null
  return { pageId, spaceId }
}

/** Stored tabs, keeping only well-formed entries and the first of each page. */
export function readTabRefs(raw: string | null): TabRef[] {
  const value = parse(raw)
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const tabs: TabRef[] = []
  for (const item of value) {
    const tab = asTabRef(item)
    if (!tab || seen.has(tab.pageId)) continue
    seen.add(tab.pageId)
    tabs.push(tab)
  }
  return tabs
}

/** A stored tab, or null when it is missing or malformed. */
export function readTabRef(raw: string | null): TabRef | null {
  return asTabRef(parse(raw))
}

/** A stored list of ids, without duplicates or non-strings. */
export function readIdList(raw: string | null): string[] {
  const value = parse(raw)
  if (!Array.isArray(value)) return []
  return [...new Set(value.filter((item): item is string => typeof item === 'string' && !!item))]
}
