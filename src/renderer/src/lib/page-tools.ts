import type { PageType } from '@shared/api'
import { isGuideDataPageId, isGuidePageId } from '@shared/guide-data'
import { lockHint } from '@shared/locks'
import { conversionTargets } from '@shared/page-convert'
import { pageFormats, type PageFormatId } from '@shared/page-formats'
import { isDeskPageId } from '@/lib/desk'
import { PAGE_TYPE_NAMES } from '@/lib/page-info'
import { isBlockPageId } from '@/lib/run-block'

/** A page as the tools see it: a stored page, or one of the virtual pages. */
export type ToolPage = {
  id: string
  spaceId: string
  title: string
  type: PageType
  folderId: string | null
  locked: boolean
  archived: boolean
  deleted: boolean
  spellcheck: boolean
}

export type VirtualKind = 'guide' | 'guide-data' | 'desk' | 'block'

export function virtualKind(id: string): VirtualKind | null {
  if (isGuidePageId(id)) return 'guide'
  if (isGuideDataPageId(id)) return 'guide-data'
  if (isDeskPageId(id)) return 'desk'
  if (isBlockPageId(id)) return 'block'
  return null
}

/** Where a list of actions is shown. Each place leaves out what it already offers. */
export type ToolPlace = 'page' | 'sidebar' | 'tab' | 'palette'

export type ToolGroup = 'open' | 'make' | 'copy' | 'export' | 'organize' | 'page' | 'remove'

export type ToolIcon =
  | 'open-tab'
  | 'open-beside'
  | 'open-parent'
  | 'duplicate'
  | 'convert'
  | 'copy'
  | 'path'
  | 'import'
  | 'export'
  | 'move'
  | 'info'
  | 'history'
  | 'runs'
  | 'lock'
  | 'unlock'
  | 'spellcheck'
  | 'archive'
  | 'unarchive'
  | 'restore'
  | 'trash'

export type ToolActionId =
  | { kind: 'open-tab' }
  | { kind: 'open-beside' }
  | { kind: 'open-parent' }
  | { kind: 'duplicate' }
  | { kind: 'convert'; to: PageType }
  | { kind: 'copy-as'; format: PageFormatId }
  | { kind: 'copy-path' }
  | { kind: 'copy-import' }
  | { kind: 'export'; format: PageFormatId }
  | { kind: 'move' }
  | { kind: 'info' }
  | { kind: 'history' }
  | { kind: 'runs' }
  | { kind: 'lock' }
  | { kind: 'spellcheck' }
  | { kind: 'archive' }
  | { kind: 'unarchive' }
  | { kind: 'restore' }
  | { kind: 'trash' }
  | { kind: 'purge' }

export type ToolAction = {
  /** Stable key: "convert:json", "copy-as:tsv", "move". */
  key: string
  action: ToolActionId
  label: string
  icon: ToolIcon
  group: ToolGroup
  /** Items with the same submenu label are shown together under it. */
  submenu?: 'Convert to' | 'Copy as' | 'Export as'
  /** Why it cannot run now; the item shows but is disabled. */
  disabled?: string
  destructive?: boolean
  /** Extra words the palette matches on. */
  keywords?: string
  /** The label outside its submenu, when "<submenu> <label>" would not read right. */
  fullLabel?: string
  /** Starts a new section inside its submenu. */
  sectionStart?: boolean
}

export type ToolOptions = {
  place: ToolPlace
  /** The page is the one open in the main pane. */
  current?: boolean
  /** The trash view is showing, so delete removes for good. */
  showTrash?: boolean
  /** Only these groups, for menus that already have the rest. */
  only?: readonly ToolGroup[]
  /** Actions the menu already has. */
  omit?: readonly ToolActionId['kind'][]
}

/** The tools the sidebar adds to its own page menus, which already open, copy, and delete. */
export const SIDEBAR_TOOLS: ToolOptions = {
  place: 'sidebar',
  only: ['make', 'copy', 'export', 'organize', 'page'],
  omit: ['duplicate']
}

export const SUBMENU_ICON: Record<NonNullable<ToolAction['submenu']>, ToolIcon> = {
  'Convert to': 'convert',
  'Copy as': 'copy',
  'Export as': 'export'
}

const SCRIPT_TYPES: readonly PageType[] = ['javascript', 'typescript']

/** A page summary from the tree, or a loaded page, as the tools see it. */
export function toolPage(
  page: {
    id: string
    title: string
    type: PageType
    folderId: string | null
    locked: boolean
    archived: boolean
    deletedAt: string | null
    spellcheck: boolean
  },
  spaceId: string
): ToolPage {
  return {
    id: page.id,
    spaceId,
    title: page.title,
    type: page.type,
    folderId: page.folderId,
    locked: page.locked,
    archived: page.archived,
    deleted: page.deletedAt !== null,
    spellcheck: page.spellcheck
  }
}

/**
 * Everything that can be done to a page from one place, in menu order: open, make, copy,
 * export, organize, page, then the destructive ones. Virtual pages get only what works on them.
 */
export function pageTools(page: ToolPage, options: ToolOptions): ToolAction[] {
  const virtual = virtualKind(page.id)
  if (virtual === 'desk') return []
  const stored = virtual === null
  const live = stored && !page.deleted
  const out: ToolAction[] = []
  const add = (
    action: ToolActionId,
    label: string,
    icon: ToolIcon,
    group: ToolGroup,
    extra: Partial<ToolAction> = {}
  ): void => {
    const key =
      'to' in action
        ? `${action.kind}:${action.to}`
        : 'format' in action
          ? `${action.kind}:${action.format}`
          : action.kind
    out.push({ key, action, label, icon, group, ...extra })
  }

  if (options.place !== 'page' && !page.deleted) {
    if (virtual === 'block') {
      add({ kind: 'open-parent' }, 'Open the page it is in', 'open-parent', 'open')
    } else if (options.place !== 'tab' && !options.current) {
      add({ kind: 'open-tab' }, 'Open in new tab', 'open-tab', 'open')
    }
    if (stored && !options.current)
      add({ kind: 'open-beside' }, 'Open beside', 'open-beside', 'open')
  }

  if (live) add({ kind: 'duplicate' }, 'Duplicate', 'duplicate', 'make')
  if (live || virtual === 'guide-data') {
    for (const to of conversionTargets(page.type)) {
      add({ kind: 'convert', to }, PAGE_TYPE_NAMES[to], 'convert', 'make', {
        submenu: 'Convert to',
        keywords: `convert make copy as ${to} ${PAGE_TYPE_NAMES[to]}`
      })
    }
  }

  for (const format of pageFormats(page.type)) {
    add({ kind: 'copy-as', format: format.id }, format.label, 'copy', 'copy', {
      submenu: 'Copy as',
      keywords: `copy clipboard ${format.label}`
    })
  }
  if (stored) {
    add({ kind: 'copy-path' }, 'Path', 'path', 'copy', {
      submenu: 'Copy as',
      fullLabel: 'Copy path',
      sectionStart: true,
      keywords: 'copy path location'
    })
  }
  if (stored && page.type !== 'markdown') {
    const what = SCRIPT_TYPES.includes(page.type)
      ? 'import'
      : page.type === 'csv'
        ? '$csv'
        : '$json'
    add({ kind: 'copy-import' }, `${what} line`, 'import', 'copy', {
      submenu: 'Copy as',
      fullLabel: `Copy ${what} line`,
      keywords: 'copy import require load script line'
    })
  }

  if (stored || virtual === 'guide-data') {
    for (const format of pageFormats(page.type)) {
      add(
        { kind: 'export', format: format.id },
        `${format.label} (${format.extension})`,
        'export',
        'export',
        {
          submenu: 'Export as',
          keywords: `export save file download ${format.label}`
        }
      )
    }
  }

  if (live) {
    add({ kind: 'move' }, 'Move to…', 'move', 'organize', {
      disabled: page.locked ? lockHint('move') : undefined,
      keywords: 'move folder'
    })
  }

  if (stored || virtual === 'guide-data') add({ kind: 'info' }, 'Page info', 'info', 'page')
  if (stored) {
    add({ kind: 'history' }, 'Version history', 'history', 'page', { keywords: 'versions restore' })
    if (SCRIPT_TYPES.includes(page.type)) add({ kind: 'runs' }, 'Run history', 'runs', 'page')
  }
  if (live) {
    add(
      { kind: 'lock' },
      page.locked ? 'Unlock page' : 'Lock page',
      page.locked ? 'unlock' : 'lock',
      'page'
    )
    add(
      { kind: 'spellcheck' },
      page.spellcheck ? 'Turn off spellcheck' : 'Turn on spellcheck',
      'spellcheck',
      'page',
      { disabled: page.locked ? lockHint('change') : undefined }
    )
  }

  if (stored) {
    if (page.deleted) {
      add({ kind: 'restore' }, 'Restore', 'restore', 'remove')
    } else if (page.archived) {
      add({ kind: 'unarchive' }, 'Unarchive', 'unarchive', 'remove', {
        disabled: page.locked ? lockHint('unarchive') : undefined
      })
    } else {
      add({ kind: 'archive' }, 'Archive', 'archive', 'remove', {
        disabled: page.locked ? lockHint('archive') : undefined
      })
    }
    if (page.deleted || options.showTrash) {
      add({ kind: 'purge' }, 'Delete forever', 'trash', 'remove', {
        destructive: true,
        disabled: page.locked ? lockHint('purge') : undefined
      })
    } else {
      add({ kind: 'trash' }, 'Move to trash', 'trash', 'remove', {
        destructive: true,
        disabled: page.locked ? lockHint('delete') : undefined,
        keywords: 'delete remove'
      })
    }
  }

  return out.filter(
    (item) =>
      (!options.only || options.only.includes(item.group)) &&
      !options.omit?.includes(item.action.kind)
  )
}

export type ToolEntry =
  | { kind: 'item'; item: ToolAction }
  | { kind: 'submenu'; label: NonNullable<ToolAction['submenu']>; items: ToolAction[] }
  | { kind: 'separator' }

/**
 * Lays actions out for a menu: submenus gathered where their first item is, and a separator
 * between groups. A submenu with one item is shown as that item, named in full.
 */
export function menuEntries(actions: ToolAction[]): ToolEntry[] {
  const out: ToolEntry[] = []
  let group: ToolGroup | null = null
  const seen = new Set<string>()
  for (const item of actions) {
    if (item.submenu && seen.has(item.submenu)) continue
    if (group !== null && item.group !== group) out.push({ kind: 'separator' })
    group = item.group
    if (!item.submenu) {
      out.push({ kind: 'item', item })
      continue
    }
    seen.add(item.submenu)
    const items = actions.filter((other) => other.submenu === item.submenu)
    if (items.length === 1) {
      out.push({ kind: 'item', item: { ...item, label: fullLabel(item) } })
    } else {
      out.push({ kind: 'submenu', label: item.submenu, items })
    }
  }
  return out
}

/** The label an action reads as on its own, outside its submenu: "Copy as TSV". */
export function fullLabel(item: ToolAction): string {
  if (item.fullLabel) return item.fullLabel
  return item.submenu ? `${item.submenu} ${item.label}` : item.label
}
