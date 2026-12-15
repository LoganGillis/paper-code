import { ChevronRight, Columns2, ExternalLink } from 'lucide-react'
import { IconBadge } from '@/components/icon-picker'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import { GUIDE_TREE, guideTrail, type GuideEntry } from '@/lib/guide/nav'
import { wantsNewTab } from '@/lib/platform'
import { cn } from '@/lib/utils'
import { useWorkspace } from '@/lib/workspace'

export type GuidePlace = 'main' | 'beside'

/** Opens a Guide page the way page links do: here, or in a new tab with ⌘-click or middle-click. */
function useGuideOpen(
  spaceId: string,
  place: GuidePlace
): (id: string, how?: 'here' | 'tab' | 'beside') => void {
  const { selectPage, openBeside } = useWorkspace()
  return (id, how = 'here') => {
    if (how === 'beside' || (how === 'here' && place === 'beside')) {
      void openBeside(id, spaceId)
      return
    }
    void selectPage(id, spaceId, { newTab: how === 'tab' })
  }
}

/** A link to a Guide page with the usual gestures and a right-click menu. */
export function GuideLink({
  entry,
  spaceId,
  place,
  className,
  current = false,
  children
}: {
  entry: GuideEntry
  spaceId: string
  place: GuidePlace
  className?: string
  current?: boolean
  children: React.ReactNode
}): React.JSX.Element {
  const open = useGuideOpen(spaceId, place)
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <button
          type="button"
          className={className}
          aria-current={current ? 'page' : undefined}
          onClick={(event) => open(entry.id, wantsNewTab(event) ? 'tab' : 'here')}
          onAuxClick={(event) => {
            if (event.button !== 1) return
            event.preventDefault()
            open(entry.id, 'tab')
          }}
        >
          {children}
        </button>
      </ContextMenuTrigger>
      <ContextMenuContent className="min-w-48">
        <ContextMenuItem onSelect={() => open(entry.id, 'tab')}>
          <ExternalLink className="size-3.5" />
          Open in new tab
        </ContextMenuItem>
        {place === 'main' && !current ? (
          <ContextMenuItem onSelect={() => open(entry.id, 'beside')}>
            <Columns2 className="size-3.5" />
            Open beside
          </ContextMenuItem>
        ) : null}
      </ContextMenuContent>
    </ContextMenu>
  )
}

/** Guide › Section › Page, each step a link except the page itself. */
export function GuideBreadcrumbs({
  pageId,
  spaceId,
  place
}: {
  pageId: string
  spaceId: string
  place: GuidePlace
}): React.JSX.Element {
  const trail = guideTrail(pageId)
  return (
    <nav aria-label="Guide path" className="guide-crumbs flex min-w-0 items-center gap-0.5">
      {trail.map((entry, index) => {
        const last = index === trail.length - 1
        return (
          <span key={entry.id} className="flex min-w-0 items-center gap-0.5">
            {index > 0 ? (
              <ChevronRight className="size-3 shrink-0 text-muted-foreground/60" />
            ) : null}
            {last ? (
              <span className="guide-crumb truncate text-foreground" aria-current="page">
                {entry.title}
              </span>
            ) : (
              <GuideLink
                entry={entry}
                spaceId={spaceId}
                place={place}
                className="guide-crumb truncate"
              >
                {index === 0 ? (
                  <IconBadge
                    icon={entry.icon}
                    color={entry.color}
                    variant="plain"
                    className="size-3.5"
                  />
                ) : null}
                {entry.title}
              </GuideLink>
            )}
          </span>
        )
      })}
    </nav>
  )
}

/** Every Guide page, sections with their pages under them; the open one is marked. */
export function GuideContents({
  pageId,
  spaceId,
  place,
  onPick
}: {
  pageId: string
  spaceId: string
  place: GuidePlace
  onPick?: () => void
}): React.JSX.Element {
  const row = (entry: GuideEntry, depth: number): React.JSX.Element => (
    <li key={entry.id}>
      <span onClickCapture={onPick} className="block">
        <GuideLink
          entry={entry}
          spaceId={spaceId}
          place={place}
          current={entry.id === pageId}
          className={cn('guide-toc-item', depth > 1 && 'guide-toc-child')}
        >
          <IconBadge
            icon={entry.icon}
            color={entry.color}
            variant="plain"
            className="size-4 shrink-0"
          />
          <span className="truncate">{entry.title}</span>
        </GuideLink>
      </span>
      {depth > 0 && entry.children.length ? (
        <ul className="guide-toc-list">{entry.children.map((child) => row(child, depth + 1))}</ul>
      ) : null}
    </li>
  )
  return (
    <nav aria-label="Guide contents">
      <ul className="guide-toc-list">
        {row(GUIDE_TREE, 0)}
        {GUIDE_TREE.children.map((entry) => row(entry, 1))}
      </ul>
    </nav>
  )
}
