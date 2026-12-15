import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Archive,
  BookOpen,
  ClipboardPaste,
  FileUp,
  House,
  Keyboard,
  Monitor,
  Moon,
  Settings,
  Sun,
  Trash2,
  X,
  type LucideIcon
} from 'lucide-react'
import { PAGE_TYPES } from '@shared/page-types'
import { defaultPageTitle, displayTitle } from '@shared/titles'
import { IconBadge } from '@/components/icon-picker'
import { TOOL_ICONS } from '@/lib/tool-icons'
import { Keys } from '@/components/shortcuts-dialog'
import { useTheme } from '@/components/theme-provider'
import { TypeBadge } from '@/components/type-badge'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList
} from '@/components/ui/command'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { isDeskPageId } from '@/lib/desk'
import { NamedIcon } from '@/lib/lucide-icons'
import { GUIDE_ENTRIES, guideLongTitle } from '@/lib/guide/nav'
import { newMenuEntries } from '@/lib/new-menu'
import { errorText, showError } from '@/lib/notify'
import {
  folderHits,
  matchScore,
  paletteHits,
  parsePaletteQuery,
  pushRecent,
  rankCommands,
  rankPages,
  tabsToClose
} from '@/lib/palette'
import { fullLabel, pageTools, toolPage } from '@/lib/page-tools'
import { wantsNewTab } from '@/lib/platform'
import { readIdList } from '@/lib/stored'
import type { ShortcutKey } from '@/lib/shortcuts'
import { openToolDialog } from '@/lib/tool-dialogs'
import { usePageTools } from '@/lib/use-page-tools'
import { useWorkspace } from '@/lib/workspace'

const RECENT_KEY = 'paper.recentPages'

type PaletteItem = {
  id: string
  label: string
  group: 'This page' | 'New' | 'Go to' | 'View' | 'Tabs' | 'Help'
  keywords?: string
  icon: React.ReactNode
  keys?: ShortcutKey[]
  run: () => void
}

function glyph(Icon: LucideIcon): React.ReactNode {
  return <Icon className="size-3.5 text-muted-foreground" />
}

const GROUP_ORDER: PaletteItem['group'][] = ['This page', 'New', 'Go to', 'Tabs', 'View', 'Help']

/**
 * The command palette: pages (recent first), folders, and every command. A leading ">" lists
 * commands only. It ranks and caps results itself, so thousands of pages stay quick.
 */
export function SearchDialog({
  open,
  onOpenChange,
  onOpenSettings
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onOpenSettings?: () => void
}): React.JSX.Element {
  const workspace = useWorkspace()
  const {
    trees,
    page,
    tabs,
    pinnedTabIds,
    selectPage,
    selectFolder,
    toggleSpace,
    openSpaceIds,
    spaceId,
    spaces,
    createPage,
    openGuide,
    openDesk,
    closeTab,
    showArchived,
    setShowArchived,
    showTrash,
    setShowTrash,
    tools
  } = workspace
  const { setPreference } = useTheme()
  const runTool = usePageTools()
  const [query, setQuery] = useState('')
  const nextQuery = useRef('')
  const openInNewTab = useRef(false)
  const [recent, setRecent] = useState<string[]>(() =>
    readIdList(window.localStorage.getItem(RECENT_KEY))
  )

  useEffect(() => {
    const id = page?.id
    if (!id || id.startsWith('paper:')) return
    setRecent((list) => {
      const next = pushRecent(list, id)
      window.localStorage.setItem(RECENT_KEY, JSON.stringify(next))
      return next
    })
  }, [page?.id])

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (!(event.metaKey || event.ctrlKey) || !event.shiftKey || event.altKey) return
      if (event.key.toLowerCase() !== 'p') return
      event.preventDefault()
      nextQuery.current = '>'
      setQuery('>')
      onOpenChange(true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onOpenChange])

  useEffect(() => {
    if (!open) return
    setQuery(nextQuery.current)
    nextQuery.current = ''
  }, [open])

  const hits = useMemo(() => paletteHits(trees), [trees])
  const folders = useMemo(() => folderHits(trees), [trees])
  const host = spaceId ?? spaces[0]?.id ?? null

  const close = (): void => onOpenChange(false)
  const later = (task: () => unknown): (() => void) => {
    return () => {
      close()
      void Promise.resolve()
        .then(task)
        .catch((cause) => showError(errorText(cause, 'That did not work')))
    }
  }

  const commands = useMemo<PaletteItem[]>(() => {
    const list: PaletteItem[] = []
    if (page && !isDeskPageId(page.id)) {
      const subject = toolPage(page, page.spaceId)
      for (const item of pageTools(subject, { place: 'palette', current: true })) {
        if (item.disabled) continue
        const Icon = TOOL_ICONS[item.icon]
        list.push({
          id: `page:${item.key}`,
          label: fullLabel(item),
          group: 'This page',
          keywords: `${item.keywords ?? ''} page`,
          icon: glyph(Icon),
          run: later(() => runTool(subject, item.action))
        })
      }
    }
    if (host) {
      for (const entry of newMenuEntries({ importAll: true })) {
        const action = entry.action
        if (action.kind === 'create') {
          list.push({
            id: `new:${action.type}`,
            label: entry.label,
            group: 'New',
            keywords: `create new ${action.type}`,
            icon: <NamedIcon name={PAGE_TYPES[action.type].icon} className="size-3.5" />,
            run: later(() => createPage(host, action.type, defaultPageTitle(action.type)))
          })
        }
      }
      list.push({
        id: 'new:clipboard',
        label: 'New page from clipboard',
        group: 'New',
        keywords: 'paste create',
        icon: glyph(ClipboardPaste),
        run: later(() => tools.createPageFromClipboard(host))
      })
      list.push({
        id: 'new:import',
        label: 'Import files…',
        group: 'New',
        keywords: 'open file csv json markdown',
        icon: glyph(FileUp),
        run: later(() => tools.importFromDialog(host))
      })
    }
    list.push(
      {
        id: 'go:desk',
        label: 'Go to the desk',
        group: 'Go to',
        keywords: 'home',
        icon: glyph(House),
        keys: ['mod', '0'],
        run: later(openDesk)
      },
      {
        id: 'go:guide',
        label: 'Open the Guide',
        group: 'Go to',
        keywords: 'help docs',
        icon: glyph(BookOpen),
        run: later(openGuide)
      }
    )
    for (const tree of Object.values(trees)) {
      list.push({
        id: `go:space:${tree.space.id}`,
        label: `Go to ${tree.space.name}`,
        group: 'Go to',
        keywords: 'space',
        icon: (
          <IconBadge
            icon={tree.space.icon}
            color={tree.space.iconColor}
            variant="plain"
            className="size-4"
          />
        ),
        run: later(() => {
          if (!openSpaceIds.includes(tree.space.id)) toggleSpace(tree.space.id)
          selectFolder(tree.space.id, null)
        })
      })
    }
    if (page && !isDeskPageId(page.id)) {
      list.push({
        id: 'tabs:close',
        label: 'Close tab',
        group: 'Tabs',
        icon: glyph(X),
        keys: ['mod', 'W'],
        run: later(() => closeTab(page.id))
      })
      const others = tabsToClose(tabs, page.id, 'others', pinnedTabIds)
      if (others.length) {
        list.push({
          id: 'tabs:others',
          label: 'Close other tabs',
          group: 'Tabs',
          icon: glyph(X),
          run: later(() => tools.closeTabs(others, page.id))
        })
      }
    }
    const all = tabsToClose(tabs, page?.id ?? '', 'all', pinnedTabIds)
    if (all.length) {
      list.push({
        id: 'tabs:all',
        label: 'Close all tabs',
        group: 'Tabs',
        icon: glyph(X),
        run: later(() => tools.closeTabs(all))
      })
    }
    list.push(
      {
        id: 'view:archive',
        label: showArchived ? 'Hide the archive' : 'Show the archive',
        group: 'View',
        keywords: 'archived pages',
        icon: glyph(Archive),
        run: later(() => {
          setShowTrash(false)
          setShowArchived(!showArchived)
        })
      },
      {
        id: 'view:trash',
        label: showTrash ? 'Hide the trash' : 'Show the trash',
        group: 'View',
        keywords: 'deleted pages bin',
        icon: glyph(Trash2),
        run: later(() => {
          setShowArchived(false)
          setShowTrash(!showTrash)
        })
      },
      {
        id: 'view:light',
        label: 'Light theme',
        group: 'View',
        keywords: 'theme appearance',
        icon: glyph(Sun),
        run: later(() => setPreference('light'))
      },
      {
        id: 'view:dark',
        label: 'Dark theme',
        group: 'View',
        keywords: 'theme appearance night',
        icon: glyph(Moon),
        run: later(() => setPreference('dark'))
      },
      {
        id: 'view:system',
        label: 'System theme',
        group: 'View',
        keywords: 'theme appearance auto',
        icon: glyph(Monitor),
        run: later(() => setPreference('system'))
      },
      {
        id: 'help:shortcuts',
        label: 'Keyboard shortcuts',
        group: 'Help',
        keywords: 'keys hotkeys',
        icon: glyph(Keyboard),
        run: later(() => openToolDialog({ kind: 'shortcuts' }))
      }
    )
    if (onOpenSettings) {
      list.push({
        id: 'help:settings',
        label: 'Settings',
        group: 'Help',
        keywords: 'preferences backup updates',
        icon: glyph(Settings),
        run: later(onOpenSettings)
      })
    }
    return list
    // `later` only closes over stable callbacks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    host,
    onOpenSettings,
    openSpaceIds,
    page,
    pinnedTabIds,
    runTool,
    showArchived,
    showTrash,
    tabs,
    tools,
    trees
  ])

  // Guide pages are offered only once something is typed, so they never crowd the empty list.
  const guideCommands = useMemo<PaletteItem[]>(
    () =>
      host
        ? GUIDE_ENTRIES.slice(1).map((entry) => ({
            id: `guide:${entry.path}`,
            label: `Guide: ${guideLongTitle(entry.id)}`,
            group: 'Help' as const,
            keywords: 'guide help docs',
            icon: <NamedIcon name={entry.icon} className="size-3.5 text-muted-foreground" />,
            run: later(() => selectPage(entry.id, host))
          }))
        : [],
    // `later` only closes over stable callbacks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [host, selectPage]
  )

  const { commandsOnly, text } = parsePaletteQuery(query)
  // With no query the page already open is left out, so Enter goes back to the one before.
  const pool = text ? hits : hits.filter((hit) => hit.page.id !== page?.id)
  const pages = commandsOnly ? [] : rankPages(pool, text, recent, text ? 30 : 8)
  const matchedCommands = rankCommands(text ? [...commands, ...guideCommands] : commands, text)
  const shownCommands = commandsOnly || text ? matchedCommands.slice(0, 40) : matchedCommands
  const shownFolders =
    commandsOnly || !text
      ? []
      : folders
          .map((folder) => ({ folder, score: matchScore(text, folder.name, folder.path) }))
          .filter((item) => item.score > 0)
          .sort((a, b) => b.score - a.score)
          .slice(0, 8)
          .map((item) => item.folder)
  const groups = GROUP_ORDER.map((group) => ({
    group,
    items: shownCommands.filter((command) => command.group === group)
  })).filter((item) => item.items.length > 0)
  // With a query, the best-matching commands come right after pages; without, pages lead.
  const commandGroups: Array<{ group: string; items: PaletteItem[] }> = text
    ? [{ group: 'Commands', items: shownCommands }].filter((item) => item.items.length)
    : groups

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="w-[min(38rem,calc(100vw-2rem))] max-w-none overflow-hidden p-0"
      >
        <DialogTitle className="sr-only">Search and commands</DialogTitle>
        <Command shouldFilter={false} loop className="[&_[cmdk-item]]:px-2 [&_[cmdk-item]]:py-1.5">
          <CommandInput
            value={query}
            onValueChange={setQuery}
            placeholder={commandsOnly ? 'Run a command…' : 'Search pages, or type > for commands…'}
            onKeyDown={(event) => {
              if (event.key === 'Enter') openInNewTab.current = event.metaKey || event.ctrlKey
            }}
          />
          <CommandList className="max-h-[min(26rem,60vh)]">
            <CommandEmpty>
              {commandsOnly ? 'No matching commands.' : 'Nothing matches.'}
            </CommandEmpty>
            {pages.length > 0 ? (
              <CommandGroup heading={text ? 'Pages' : 'Recent'}>
                {pages.map((item) => (
                  <CommandItem
                    key={item.page.id}
                    value={`page:${item.page.id}`}
                    onPointerDown={(event) => {
                      openInNewTab.current = wantsNewTab(event)
                    }}
                    onSelect={() => {
                      const newTab = openInNewTab.current
                      openInNewTab.current = false
                      close()
                      void selectPage(item.page.id, item.spaceId, { newTab })
                    }}
                  >
                    <IconBadge
                      icon={item.page.icon}
                      color={item.page.iconColor}
                      className="size-5"
                    />
                    <span className="min-w-0 flex-1 truncate">{displayTitle(item.page.title)}</span>
                    <span className="max-w-[40%] truncate text-xs text-muted-foreground">
                      {item.path}
                    </span>
                    <TypeBadge type={item.page.type} />
                  </CommandItem>
                ))}
              </CommandGroup>
            ) : null}
            {commandGroups.map(({ group, items }) => (
              <CommandGroup key={group} heading={group}>
                {items.map((command) => (
                  <CommandItem key={command.id} value={command.id} onSelect={command.run}>
                    <span className="flex size-5 items-center justify-center">{command.icon}</span>
                    <span className="min-w-0 flex-1 truncate">{command.label}</span>
                    {command.keys ? <Keys keys={command.keys} /> : null}
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
            {shownFolders.length > 0 ? (
              <CommandGroup heading="Folders">
                {shownFolders.map((item) => (
                  <CommandItem
                    key={item.id}
                    value={`folder:${item.id}`}
                    onSelect={() => {
                      selectFolder(item.spaceId, item.id)
                      if (!openSpaceIds.includes(item.spaceId)) toggleSpace(item.spaceId)
                      close()
                    }}
                  >
                    <IconBadge
                      icon={item.icon}
                      color={item.iconColor}
                      variant="plain"
                      className="size-5"
                    />
                    <span className="min-w-0 flex-1 truncate">{item.name}</span>
                    <span className="truncate text-xs text-muted-foreground">{item.path}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            ) : null}
          </CommandList>
          <div className="tools-palette-hint">
            <span>
              <Keys keys={['↑']} />
              <Keys keys={['↓']} />
              move
            </span>
            <span>
              <Keys keys={['Enter']} />
              open
            </span>
            <span>
              <Keys keys={['mod', 'Enter']} />
              new tab
            </span>
            <span className="ml-auto">
              <Keys keys={['>']} />
              commands
            </span>
          </div>
        </Command>
      </DialogContent>
    </Dialog>
  )
}
