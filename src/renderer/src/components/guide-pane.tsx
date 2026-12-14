import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, PanelLeft } from 'lucide-react'
import type { Page } from '@shared/api'
import { ICON_ACCENT } from '@shared/icons'
import { GuideBreadcrumbs, GuideContents, GuideLink, type GuidePlace } from '@/components/guide-nav'
import { IconBadge } from '@/components/icon-picker'
import { MarkdownEditor } from '@/components/markdown-editor'
import { PageActions } from '@/components/page-actions'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { GUIDE_PAGE_ID } from '@/lib/guide'
import { guideEntry, guideNeighbors, type GuideEntry } from '@/lib/guide/nav'
import { cn } from '@/lib/utils'
import { useWorkspace } from '@/lib/workspace'

const RAIL_KEY = 'paper.guideRail'
/** Below this pane width the contents open as a popover instead of a rail. */
const RAIL_MIN_WIDTH = 960

function usePaneWidth(ref: React.RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const node = ref.current
    if (!node) return
    const observer = new ResizeObserver(([item]) => setWidth(item.contentRect.width))
    observer.observe(node)
    return () => observer.disconnect()
  }, [ref])
  return width
}

const noop = (): void => {}

/** A read-only Guide page: contents rail, breadcrumbs, the doc, its child pages, prev / next. */
export function GuidePane({
  page,
  active,
  place = 'main'
}: {
  page: Page
  active: boolean
  place?: GuidePlace
}): React.JSX.Element | null {
  const { preserveEditorFocus } = useWorkspace()
  const entry = guideEntry(page.id)
  const box = useRef<HTMLElement>(null)
  const width = usePaneWidth(box)
  const [railOpen, setRailOpen] = useState(() => window.localStorage.getItem(RAIL_KEY) !== 'closed')
  const [contentsOpen, setContentsOpen] = useState(false)
  const wide = width === 0 || width >= RAIL_MIN_WIDTH
  const showRail = wide && railOpen

  if (!entry) return null
  const isHome = entry.id === GUIDE_PAGE_ID
  const { prev, next } = guideNeighbors(page.id)

  const toggleRail = (): void => {
    const open = !railOpen
    setRailOpen(open)
    window.localStorage.setItem(RAIL_KEY, open ? 'open' : 'closed')
  }

  return (
    <article
      ref={box}
      className={cn(
        'guide accent-select flex h-full min-h-0 select-text',
        place === 'beside' && 'guide-beside'
      )}
      style={{ '--page-accent': ICON_ACCENT[page.iconColor] } as React.CSSProperties}
    >
      {showRail ? (
        <aside className="guide-rail" aria-label="Guide">
          <GuideContents pageId={page.id} spaceId={page.spaceId} place={place} />
        </aside>
      ) : null}

      <div className="guide-scroll min-h-0 min-w-0 flex-1 overflow-auto">
        <div className="guide-bar">
          {wide ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-7"
              aria-label={railOpen ? 'Hide Guide contents' : 'Show Guide contents'}
              aria-pressed={railOpen}
              onClick={toggleRail}
            >
              <PanelLeft className="size-4" />
            </Button>
          ) : (
            <Popover open={contentsOpen} onOpenChange={setContentsOpen}>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-7"
                  aria-label="Guide contents"
                >
                  <PanelLeft className="size-4" />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="start" className="guide-popover w-64 p-1.5">
                <GuideContents
                  pageId={page.id}
                  spaceId={page.spaceId}
                  place={place}
                  onPick={() => setContentsOpen(false)}
                />
              </PopoverContent>
            </Popover>
          )}
          <GuideBreadcrumbs pageId={page.id} spaceId={page.spaceId} place={place} />
          <div className="ml-auto flex items-center">
            <PageActions page={page} />
          </div>
        </div>

        <div className="guide-column">
          <header className="guide-head">
            <IconBadge icon={entry.icon} color={entry.color} className="guide-head-icon" />
            <h1 className="guide-title">{entry.title}</h1>
            <p className="guide-lead">{entry.blurb}</p>
          </header>

          <div className="guide-doc">
            <MarkdownEditor
              content={page.content}
              restoreFocus={active && preserveEditorFocus}
              pageId={page.id}
              spaceId={page.spaceId}
              readOnly
              spellcheck={false}
              placeholder=""
              onChange={noop}
              active={active}
            />
          </div>

          {entry.children.length ? (
            <section
              className="guide-children"
              aria-label={isHome ? 'Sections' : 'In this section'}
            >
              <h2 className="guide-kicker">{isHome ? 'Sections' : 'In this section'}</h2>
              <div className={cn('guide-cards', isHome && 'guide-cards-home')}>
                {entry.children.map((child) => (
                  <GuideCard key={child.id} entry={child} spaceId={page.spaceId} place={place} />
                ))}
              </div>
            </section>
          ) : null}

          {prev || next ? (
            <nav className="guide-pager" aria-label="Previous and next">
              {prev ? (
                <GuideLink
                  entry={prev}
                  spaceId={page.spaceId}
                  place={place}
                  className="guide-pager-link"
                >
                  <span className="guide-pager-label">
                    <ArrowLeft className="size-3.5" />
                    Previous
                  </span>
                  <span className="guide-pager-title">{prev.title}</span>
                </GuideLink>
              ) : (
                <span />
              )}
              {next ? (
                <GuideLink
                  entry={next}
                  spaceId={page.spaceId}
                  place={place}
                  className="guide-pager-link guide-pager-next"
                >
                  <span className="guide-pager-label">
                    Next
                    <ArrowRight className="size-3.5" />
                  </span>
                  <span className="guide-pager-title">{next.title}</span>
                </GuideLink>
              ) : null}
            </nav>
          ) : null}
        </div>
      </div>
    </article>
  )
}

function GuideCard({
  entry,
  spaceId,
  place
}: {
  entry: GuideEntry
  spaceId: string
  place: GuidePlace
}): React.JSX.Element {
  return (
    <GuideLink entry={entry} spaceId={spaceId} place={place} className="guide-card">
      <IconBadge icon={entry.icon} color={entry.color} className="size-7" />
      <span className="guide-card-title">{entry.title}</span>
      <span className="guide-card-blurb">{entry.blurb}</span>
      {entry.children.length ? (
        <span className="guide-card-more">
          {entry.children.map((child) => child.title).join(' · ')}
        </span>
      ) : null}
    </GuideLink>
  )
}
