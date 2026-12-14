export const SLASH_GROUPS = ['Basic', 'Lists', 'Media', 'Layout', 'Paper'] as const
export type SlashGroup = (typeof SLASH_GROUPS)[number]

export type SlashEntry = {
  title: string
  group: SlashGroup
  hint: string
  aliases: string[]
  /** Needs the full editor (not the compact one used for descriptions). */
  rich?: boolean
  /** Inserts a block, so it is not offered inside a table cell. */
  block?: boolean
  /** Lays out columns, so it is not offered inside a column. */
  layout?: boolean
}

export type SlashPlace = { compact: boolean; inCell: boolean; inColumn: boolean }

const words = (text: string): string[] =>
  text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)

/** How well `entry` matches `query`: lower is better, null for no match. */
export function slashRank(entry: SlashEntry, query: string): number | null {
  const q = query.trim().toLowerCase()
  if (!q) return 0
  const title = entry.title.toLowerCase()
  if (title.startsWith(q)) return 0
  if (entry.aliases.some((alias) => alias === q)) return 1
  if (words(entry.title).some((word) => word.startsWith(q))) return 2
  if (entry.aliases.some((alias) => alias.startsWith(q))) return 3
  if (title.replace(/\s+/g, '').includes(q)) return 4
  if (entry.group.toLowerCase().startsWith(q)) return 5
  return null
}

/**
 * Entries usable at `place` that match `query`. With no query they keep their group order; with
 * one, the best matches come first (stable within a rank).
 */
export function filterSlash<T extends SlashEntry>(
  entries: T[],
  query: string,
  place: SlashPlace
): T[] {
  const usable = entries.filter(
    (entry) =>
      !(place.compact && entry.rich) &&
      !(place.inCell && entry.block) &&
      !(place.inColumn && entry.layout)
  )
  if (!query.trim()) return usable
  return usable
    .map((entry, index) => ({ entry, index, rank: slashRank(entry, query) }))
    .filter((hit): hit is { entry: T; index: number; rank: number } => hit.rank !== null)
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((hit) => hit.entry)
}
