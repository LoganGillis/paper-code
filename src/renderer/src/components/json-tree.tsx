import {
  memo,
  useDeferredValue,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import { ChevronRight, ChevronsDownUp, ChevronsUpDown, Search, X } from 'lucide-react'
import { EditorBarButton } from '@/components/editor-bar'
import { EmptyState } from '@/components/empty-state'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import { Input } from '@/components/ui/input'
import { Kbd } from '@/components/ui/kbd'
import {
  ancestorsOf,
  copyText,
  countLabel,
  expandBelow,
  expandTo,
  filterTree,
  flattenTree,
  indexOfPath,
  keyLabel,
  matchRange,
  openRows,
  parentIndex,
  previewLabel,
  startLevel,
  toggleRow,
  valueLabel,
  type TreeExpansion,
  type TreeRow,
  type TreeRows
} from '@/lib/json-tree'
import { errorText, showError } from '@/lib/notify'
import { isMac } from '@/lib/platform'
import { cn } from '@/lib/utils'

const ROW_HEIGHT = 24
const INDENT = 14
// Deeper rows stop stepping right, or they would leave the pane.
const MAX_INDENT = 32
const OVERSCAN = 8

const NO_FLIPS: ReadonlySet<string> = new Set()

/** A list the last toggle already worked out, so the next render does not walk the tree again. */
type Patched = { value: unknown; expansion: TreeExpansion; tree: TreeRows }

function Marked({ text, needle }: { text: string; needle: string }): React.JSX.Element {
  const range = needle ? matchRange(text, needle) : null
  if (!range) return <>{text}</>
  return (
    <>
      {text.slice(0, range[0])}
      <mark className="json-hit">{text.slice(range[0], range[1])}</mark>
      {text.slice(range[1])}
    </>
  )
}

const TreeLine = memo(function TreeLine({
  row,
  index,
  id,
  active,
  needle
}: {
  row: TreeRow
  index: number
  id: string
  active: boolean
  needle: string
}): React.JSX.Element {
  const holds = row.kind === 'array' || row.kind === 'object'
  return (
    <div
      id={id}
      role="treeitem"
      aria-level={row.depth + 1}
      aria-selected={active}
      aria-expanded={row.count > 0 ? row.open : undefined}
      data-row={index}
      className={cn('json-row', active && 'json-row-active')}
      style={{ paddingLeft: 10 + Math.min(row.depth, MAX_INDENT) * INDENT }}
    >
      <span className="json-twist" aria-hidden>
        {row.count > 0 ? <ChevronRight className={cn('size-3', row.open && 'rotate-90')} /> : null}
      </span>
      <span className="json-label">
        {row.key === null ? (
          <span className="json-root">{keyLabel(null)}</span>
        ) : (
          <>
            <span
              data-part="key"
              title="Copy path"
              className={cn('json-copy', typeof row.key === 'number' ? 'json-index' : 'json-key')}
            >
              <Marked text={keyLabel(row.key)} needle={typeof row.key === 'string' ? needle : ''} />
            </span>
            <span className="json-colon">:</span>
          </>
        )}
      </span>
      {holds ? (
        <>
          <span className="json-count">
            {row.count > 0 ? countLabel(row.kind, row.count) : row.kind === 'array' ? '[]' : '{}'}
          </span>
          {row.count > 0 && !row.open ? (
            <span className="json-preview">{previewLabel(row.value)}</span>
          ) : null}
        </>
      ) : (
        <span
          data-part="value"
          title="Copy value"
          className={cn('json-value json-copy', `json-${row.kind}`)}
        >
          <Marked text={valueLabel(row.value)} needle={needle} />
        </span>
      )}
    </div>
  )
})

function listNote(tree: TreeRows, found: { matches: number } | null): string | null {
  const shown = tree.rows.length.toLocaleString()
  if (!found) return tree.capped ? `First ${shown} rows shown` : null
  if (found.matches === 0) return 'No matches'
  const matches = found.matches.toLocaleString()
  if (tree.capped) return `${matches}+ matches, first ${shown} rows shown`
  return found.matches === 1 ? '1 match' : `${matches} matches`
}

/**
 * A JSON value as a tree: rows that open and close, a filter, and copying by click or key.
 * Only the rows in view are drawn, and only open lists and objects are walked.
 */
export function JsonTree({
  value,
  expansion,
  onExpansion,
  onPath,
  onNote,
  onCopied
}: {
  value: unknown
  /** Null until a row is opened or closed: the tree then starts as deep as reads well. */
  expansion: TreeExpansion | null
  onExpansion: (next: TreeExpansion) => void
  /** The active row's path, or null when no row shows. */
  onPath: (path: string | null) => void
  /** What to say about the list: how many rows matched, or that it was cut short. */
  onNote: (note: string | null) => void
  /** Called with `Copied value`, `Copied path`, or `Copied key`. */
  onCopied: (what: string) => void
}): React.JSX.Element {
  const treeId = useId()
  const scrollerRef = useRef<HTMLDivElement>(null)
  const filterRef = useRef<HTMLInputElement>(null)

  const start = useMemo(() => expandTo(startLevel(value)), [value])
  const current = expansion ?? start
  const [patched, setPatched] = useState<Patched | null>(null)
  const tree = useMemo(
    () =>
      patched && patched.value === value && patched.expansion === current
        ? patched.tree
        : flattenTree(value, current),
    [current, patched, value]
  )

  const [query, setQuery] = useState('')
  const deferred = useDeferredValue(query)
  // An emptied box applies at once; typing may lag a render behind.
  const needle = query.trim() && deferred.trim() ? deferred : ''
  const [flipped, setFlipped] = useState<ReadonlySet<string>>(NO_FLIPS)
  const found = useMemo(
    () => (needle ? filterTree(value, needle, flipped) : null),
    [flipped, needle, value]
  )

  const shown = found ?? tree
  const rows = shown.rows
  const [active, setActive] = useState(0)
  const at = Math.max(0, Math.min(active, rows.length - 1))
  const activeRow: TreeRow | undefined = rows[at]

  const [scrollTop, setScrollTop] = useState(0)
  const [height, setHeight] = useState(0)
  // A new object each time, so asking for the same row twice still scrolls to it.
  const [reveal, setReveal] = useState<{ index: number } | null>(null)

  useEffect(() => {
    const node = scrollerRef.current
    if (!node) return
    const observer = new ResizeObserver(() => setHeight(node.clientHeight))
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  // After the commit: by then the list is as tall as its new rows.
  useLayoutEffect(() => {
    const node = scrollerRef.current
    if (!reveal || !node) return
    const top = reveal.index * ROW_HEIGHT
    const from = node.scrollTop
    let to = from
    if (top < from) to = top
    else if (top + ROW_HEIGHT > from + node.clientHeight) to = top + ROW_HEIGHT - node.clientHeight
    if (to === from) return
    node.scrollTop = to
    setScrollTop(node.scrollTop)
  }, [reveal])

  const activePath = activeRow ? activeRow.path : null
  useEffect(() => onPath(activePath), [activePath, onPath])

  const note = listNote(shown, found)
  useEffect(() => onNote(note), [note, onNote])

  const move = (index: number): void => {
    const next = Math.max(0, Math.min(index, rows.length - 1))
    setActive(next)
    setReveal({ index: next })
  }

  const show = (next: TreeExpansion, list: TreeRows): void => {
    setPatched({ value, expansion: next, tree: list })
    onExpansion(next)
  }

  const toggleAt = (index: number): void => {
    const row = rows[index]
    if (!row || row.count === 0) return
    if (found) {
      const next = new Set(flipped)
      if (!next.delete(row.path)) next.add(row.path)
      setFlipped(next)
      return
    }
    const next = toggleRow(value, tree, index, current)
    show(next.expansion, next.tree)
  }

  const setLevel = (level: number): void => {
    // Collapsing hides the active row: keep its ancestor that stays in view.
    let keep = at
    if (level === 1) while (keep > 0 && rows[keep].depth > 1) keep = parentIndex(rows, keep)
    const path = rows[keep]?.path ?? ''
    const next = expandTo(level)
    const list = flattenTree(value, next)
    const index = Math.max(0, indexOfPath(list.rows, path))
    show(next, list)
    setActive(index)
    setReveal({ index })
  }

  const expandAllBelow = (row: TreeRow): void => {
    const next = expandBelow(current, row.path)
    show(next, flattenTree(value, next))
  }

  const focusTree = (): void => scrollerRef.current?.focus({ preventScroll: true })

  const changeQuery = (next: string): void => {
    setQuery(next)
    setFlipped(NO_FLIPS)
    setActive(0)
    setReveal({ index: 0 })
  }

  // Leaves the filter with the row that was active still in view, opened up in the whole tree.
  const clearFilter = (): void => {
    setQuery('')
    setFlipped(NO_FLIPS)
    if (!found || !activeRow) return
    const next = openRows(current, ancestorsOf(rows, at))
    const list = flattenTree(value, next)
    const index = Math.max(0, indexOfPath(list.rows, activeRow.path))
    show(next, list)
    setActive(index)
    setReveal({ index })
  }

  const copy = (text: string, what: string): void => {
    navigator.clipboard
      .writeText(text)
      .then(() => onCopied(what))
      .catch((cause) => showError(errorText(cause, 'Could not copy to the clipboard')))
  }
  const copyValue = (row: TreeRow): void => copy(copyText(row.value), 'Copied value')
  const copyPath = (row: TreeRow): void => {
    if (row.key !== null) copy(row.path, 'Copied path')
  }
  const copyKey = (row: TreeRow): void => {
    if (row.key !== null) copy(String(row.key), 'Copied key')
  }

  const rowAt = (target: EventTarget): number => {
    const line = (target as HTMLElement).closest<HTMLElement>('[data-row]')
    return line ? Number(line.dataset.row) : -1
  }

  const onClick = (event: React.MouseEvent<HTMLDivElement>): void => {
    const index = rowAt(event.target)
    const row = rows[index]
    if (!row) return
    setActive(index)
    const part = (event.target as HTMLElement).closest<HTMLElement>('[data-part]')?.dataset.part
    if (part === 'key') copyPath(row)
    else if (part === 'value') copyValue(row)
    else toggleAt(index)
  }

  const onContextMenu = (event: React.MouseEvent<HTMLDivElement>): void => {
    const index = rowAt(event.target)
    if (rows[index]) setActive(index)
    // With no row there is nothing for the menu to act on.
    else if (!activeRow) event.preventDefault()
  }

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    if (event.target !== event.currentTarget || event.altKey) return
    const key = event.key.toLowerCase()
    if (event.metaKey || event.ctrlKey) {
      if (key === 'f') {
        event.preventDefault()
        filterRef.current?.focus()
      } else if (key === 'c' && activeRow) {
        event.preventDefault()
        if (event.shiftKey) copyPath(activeRow)
        else copyValue(activeRow)
      }
      return
    }
    if (key === '/') {
      event.preventDefault()
      filterRef.current?.focus()
      return
    }
    if (!activeRow) return
    const page = Math.max(1, Math.floor(height / ROW_HEIGHT) - 1)
    if (key === 'arrowdown') move(at + 1)
    else if (key === 'arrowup') move(at - 1)
    else if (key === 'arrowright') {
      if (activeRow.open) move(at + 1)
      else toggleAt(at)
    } else if (key === 'arrowleft') {
      if (activeRow.open) toggleAt(at)
      else if (at > 0) move(parentIndex(rows, at))
    } else if (key === 'enter' || key === ' ') toggleAt(at)
    else if (key === 'home') move(0)
    else if (key === 'end') move(rows.length - 1)
    else if (key === 'pagedown') move(at + page)
    else if (key === 'pageup') move(at - page)
    else return
    event.preventDefault()
  }

  const total = rows.length * ROW_HEIGHT
  const top = Math.max(0, Math.min(scrollTop, total - height))
  const first = Math.max(0, Math.floor(top / ROW_HEIGHT) - OVERSCAN)
  const last = Math.min(rows.length, Math.ceil((top + height) / ROW_HEIGHT) + OVERSCAN)
  const mod = isMac() ? '⌘' : 'Ctrl+'
  const shift = isMac() ? '⇧' : 'Shift+'

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 border-b border-border/50 px-3 py-1.5">
        <div className="relative w-64 max-w-full">
          <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            ref={filterRef}
            value={query}
            placeholder="Filter keys and values"
            aria-label="Filter keys and values"
            spellCheck={false}
            className="h-7 px-7 text-[12px]"
            onChange={(event) => changeQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault()
                clearFilter()
                focusTree()
              } else if (event.key === 'Enter' || event.key === 'ArrowDown') {
                event.preventDefault()
                focusTree()
              }
            }}
          />
          {query ? (
            <button
              type="button"
              aria-label="Clear the filter"
              className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded-sm p-0.5 text-muted-foreground hover:text-foreground"
              onClick={() => {
                clearFilter()
                focusTree()
              }}
            >
              <X className="size-3.5" />
            </button>
          ) : (
            <Kbd className="absolute top-1/2 right-1.5 -translate-y-1/2">/</Kbd>
          )}
        </div>
        <div className="ml-auto flex items-center gap-1">
          <EditorBarButton
            className="text-muted-foreground"
            disabled={found != null}
            onClick={() => setLevel(Infinity)}
          >
            <ChevronsUpDown />
            Expand all
          </EditorBarButton>
          <EditorBarButton
            className="text-muted-foreground"
            disabled={found != null}
            onClick={() => setLevel(1)}
          >
            <ChevronsDownUp />
            Collapse all
          </EditorBarButton>
        </div>
      </div>
      <div className="relative min-h-0 flex-1">
        <ContextMenu>
          <ContextMenuTrigger asChild>
            <div
              ref={scrollerRef}
              role="tree"
              tabIndex={0}
              aria-label="JSON tree"
              aria-activedescendant={activeRow ? `${treeId}-${at}` : undefined}
              className="json-tree absolute inset-0 overflow-x-hidden overflow-y-auto"
              onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
              onClick={onClick}
              onContextMenu={onContextMenu}
              onKeyDown={onKeyDown}
            >
              <div style={{ height: total }}>
                <div style={{ transform: `translateY(${first * ROW_HEIGHT}px)` }}>
                  {rows.slice(first, last).map((row, offset) => (
                    <TreeLine
                      key={row.path || '(root)'}
                      row={row}
                      index={first + offset}
                      id={`${treeId}-${first + offset}`}
                      active={first + offset === at}
                      needle={needle}
                    />
                  ))}
                </div>
              </div>
            </div>
          </ContextMenuTrigger>
          {activeRow ? (
            <ContextMenuContent>
              <ContextMenuItem onSelect={() => copyValue(activeRow)}>
                Copy value
                <ContextMenuShortcut>{mod}C</ContextMenuShortcut>
              </ContextMenuItem>
              <ContextMenuItem
                disabled={activeRow.key === null}
                onSelect={() => copyPath(activeRow)}
              >
                Copy path
                <ContextMenuShortcut>
                  {shift}
                  {mod}C
                </ContextMenuShortcut>
              </ContextMenuItem>
              <ContextMenuItem
                disabled={activeRow.key === null}
                onSelect={() => copyKey(activeRow)}
              >
                Copy key
              </ContextMenuItem>
              <ContextMenuSeparator />
              <ContextMenuItem
                disabled={activeRow.count === 0 || found != null}
                onSelect={() => expandAllBelow(activeRow)}
              >
                Expand all below
              </ContextMenuItem>
              <ContextMenuItem disabled={!activeRow.open} onSelect={() => toggleAt(at)}>
                Collapse
              </ContextMenuItem>
            </ContextMenuContent>
          ) : null}
        </ContextMenu>
        {rows.length === 0 ? (
          <EmptyState size="xs" className="pointer-events-none absolute inset-0">
            Nothing matches “{needle}”.
          </EmptyState>
        ) : null}
      </div>
    </div>
  )
}
