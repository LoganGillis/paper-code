import { GUIDE_PAGE_ID, guidePageId, guidePagePath } from '@shared/guide-data'
import type { PageSummary } from '@shared/api'
import type { IconColorId, IconName } from '@shared/icons'

/** One Guide page as the navigation sees it. `path` is `''` for the home page. */
export type GuideEntry = {
  id: string
  path: string
  title: string
  icon: IconName
  color: IconColorId
  /** One line for cards and the contents list. */
  blurb: string
  children: GuideEntry[]
}

type Outline = Omit<GuideEntry, 'id' | 'path' | 'children'> & {
  slug: string
  children?: Outline[]
}

const OUTLINE: Outline = {
  slug: '',
  title: 'Guide',
  icon: 'BookOpen',
  color: 'slate',
  blurb: 'How Paper works, with examples you can run.',
  children: [
    {
      slug: 'start',
      title: 'Getting started',
      icon: 'Compass',
      color: 'sky',
      blurb: 'Spaces, folders, pages, tabs, split view, and the desk.'
    },
    {
      slug: 'writing',
      title: 'Writing',
      icon: 'PenLine',
      color: 'peach',
      blurb: 'Notes with headings, lists, callouts, tables, and more.',
      children: [
        {
          slug: 'blocks',
          title: 'Blocks',
          icon: 'Layers',
          color: 'peach',
          blurb: 'Every block the slash menu can add.'
        },
        {
          slug: 'links',
          title: 'Links and sub-pages',
          icon: 'Link',
          color: 'peach',
          blurb: 'Link pages with [[, nest notes, and embed tables.'
        },
        {
          slug: 'formatting',
          title: 'Formatting',
          icon: 'Type',
          color: 'peach',
          blurb: 'Marks, colors, Markdown shortcuts, and find.'
        }
      ]
    },
    {
      slug: 'tables',
      title: 'Tables',
      icon: 'Table2',
      color: 'sage',
      blurb: 'The CSV grid: edit, filter, find, sort, and reshape.',
      children: [
        {
          slug: 'charts',
          title: 'Charts',
          icon: 'LineChart',
          color: 'sage',
          blurb: 'Bar, line, and area charts of any CSV page.'
        }
      ]
    },
    {
      slug: 'json',
      title: 'JSON pages',
      icon: 'Braces',
      color: 'amber',
      blurb: 'Text, tree, and table views, and the tools to tidy data.'
    },
    {
      slug: 'scripts',
      title: 'Scripts',
      icon: 'Terminal',
      color: 'indigo',
      blurb: 'Run JavaScript and TypeScript against your own pages.',
      children: [
        {
          slug: 'imports',
          title: 'Loading pages',
          icon: 'Files',
          color: 'indigo',
          blurb: 'Import pages by name or path, across folders and spaces.'
        },
        {
          slug: 'output',
          title: 'Output and history',
          icon: 'ScrollText',
          color: 'indigo',
          blurb: 'The output panel, its docks, and past runs.'
        }
      ]
    },
    {
      slug: 'helpers',
      title: '$ helpers',
      icon: 'Sparkles',
      color: 'lilac',
      blurb: 'The small library every script gets: dates, tables, JSON, and more.',
      children: [
        {
          slug: 'dates',
          title: 'Dates',
          icon: 'Calendar',
          color: 'lilac',
          blurb: '$today, $date, and chainable date maths.'
        },
        {
          slug: 'tables',
          title: 'Tables',
          icon: 'Table2',
          color: 'lilac',
          blurb: '$csv and $Table: filter, group, join, and reshape rows.'
        },
        {
          slug: 'json',
          title: 'JSON',
          icon: 'Braces',
          color: 'lilac',
          blurb: '$json: read, query, compare, and reshape values.'
        },
        {
          slug: 'saving',
          title: 'Saving pages',
          icon: 'Archive',
          color: 'lilac',
          blurb: 'Write CSV and JSON pages from a script.'
        },
        {
          slug: 'formatting',
          title: 'Formatting',
          icon: 'Hash',
          color: 'lilac',
          blurb: '$fmt for numbers, money, sizes, and lists.'
        },
        {
          slug: 'secrets',
          title: 'Secrets',
          icon: 'Key',
          color: 'lilac',
          blurb: '$secret and $secrets: API keys without pasting them in.'
        }
      ]
    },
    {
      slug: 'tools',
      title: 'Page tools',
      icon: 'Wrench',
      color: 'mint',
      blurb: 'Convert, copy, export, import, move, and the command palette.'
    },
    {
      slug: 'keyboard',
      title: 'Keyboard',
      icon: 'Zap',
      color: 'slate',
      blurb: 'Every shortcut, in one place.'
    },
    {
      slug: 'data',
      title: 'Data and privacy',
      icon: 'Shield',
      color: 'rose',
      blurb: 'Where pages live, backups, secrets, and the trash.'
    }
  ]
}

function build(outline: Outline, parentPath: string | null): GuideEntry {
  const path =
    parentPath === null ? '' : parentPath ? `${parentPath}/${outline.slug}` : outline.slug
  return {
    id: guidePageId(path),
    path,
    title: outline.title,
    icon: outline.icon,
    color: outline.color,
    blurb: outline.blurb,
    children: (outline.children ?? []).map((child) => build(child, path))
  }
}

export const GUIDE_TREE: GuideEntry = build(OUTLINE, null)

/** Every Guide page in reading order: home first, then each section followed by its pages. */
export const GUIDE_ENTRIES: GuideEntry[] = (() => {
  const list: GuideEntry[] = []
  const walk = (entry: GuideEntry): void => {
    list.push(entry)
    entry.children.forEach(walk)
  }
  walk(GUIDE_TREE)
  return list
})()

const BY_ID = new Map(GUIDE_ENTRIES.map((entry) => [entry.id, entry]))

export function guideEntry(id: string): GuideEntry | undefined {
  return guidePagePath(id) === null ? undefined : BY_ID.get(id)
}

export function isKnownGuidePage(id: string): boolean {
  return guideEntry(id) !== undefined
}

/** Home down to the page itself; empty for an unknown id. */
export function guideTrail(id: string): GuideEntry[] {
  const target = guideEntry(id)
  if (!target) return []
  const trail: GuideEntry[] = []
  const walk = (entry: GuideEntry): boolean => {
    trail.push(entry)
    if (entry === target || entry.children.some(walk)) return true
    trail.pop()
    return false
  }
  walk(GUIDE_TREE)
  return trail
}

export function guideParent(id: string): GuideEntry | undefined {
  const trail = guideTrail(id)
  return trail.length > 1 ? trail[trail.length - 2] : undefined
}

/** The pages before and after this one in reading order. */
export function guideNeighbors(id: string): { prev?: GuideEntry; next?: GuideEntry } {
  const index = GUIDE_ENTRIES.findIndex((entry) => entry.id === id)
  if (index < 0) return {}
  return { prev: GUIDE_ENTRIES[index - 1], next: GUIDE_ENTRIES[index + 1] }
}

/** The title a tab or link shows: subpages that share a name carry their section's. */
export function guideLongTitle(id: string): string {
  const entry = guideEntry(id)
  if (!entry) return 'Guide'
  const parent = guideParent(id)
  const twin = GUIDE_ENTRIES.some((other) => other !== entry && other.title === entry.title)
  return twin && parent && parent.id !== GUIDE_PAGE_ID
    ? `${parent.title}: ${entry.title}`
    : entry.title
}

/** What tabs, links and lists show for a Guide page before it is opened. */
export function guidePageSummary(id: string): PageSummary | undefined {
  const entry = guideEntry(id)
  if (!entry) return undefined
  return {
    id,
    title: guideLongTitle(id),
    type: 'markdown',
    folderId: null,
    sortOrder: 0,
    archived: false,
    deletedAt: null,
    locked: true,
    spellcheck: false,
    icon: entry.icon,
    iconColor: entry.color,
    updatedAt: ''
  }
}
