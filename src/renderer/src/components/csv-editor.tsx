import {
  useDeferredValue,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import { toast } from 'sonner'
import {
  ArrowDownAZ,
  ArrowUpZA,
  ChevronDown,
  ClipboardPaste,
  Copy,
  Filter,
  Lock,
  Scissors,
  Trash2
} from 'lucide-react'
import { parseClipboardGrid, serializeCsv } from '@shared/csv'
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from '@/components/ui/context-menu'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { GridMenuItems } from '@/components/grid-menu'
import { GridFindBar, GridRow, SplitDialog, type FindState } from '@/components/csv-grid-parts'
import { StatusLine } from '@/components/status-line'
import {
  cellSel,
  clampSel,
  columnLabel,
  gridFrom,
  gridRow,
  gridRows,
  normalize,
  selectionText,
  setCell,
  stepSel,
  type GridView,
  type Sel
} from '@/lib/csv-grid'
import * as ops from '@/lib/csv-ops'
import {
  describeFilter,
  filterRows,
  findMatches,
  findPattern,
  nextMatch,
  parseFilter,
  replaceEverywhere,
  replaceInCell,
  type ColumnFilter
} from '@/lib/csv-filter'
import {
  FILTER_HEIGHT,
  HEADER_HEIGHT,
  ROW_HEIGHT,
  columnAt,
  columnRange,
  fitColumn,
  gridMeasure,
  gutterWidth,
  loadWidths,
  offsetsOf,
  resolveWidths,
  revealOffset,
  rowRange,
  saveWidths,
  withWidth
} from '@/lib/csv-layout'
import { formatStat, selectionStats } from '@/lib/csv-stats'
import { createEchoGuard } from '@/lib/echo-guard'
import type { MenuEntry } from '@/lib/grid-menu'
import { onCommitOpenEdits } from '@/lib/open-edits'
import { errorText, showError } from '@/lib/notify'
import { isMac, modSymbol } from '@/lib/platform'
import { cn } from '@/lib/utils'

type Grid = string[][]
type Edit = { r: number; c: number; value: string }
type Snapshot = { rows: Grid; widths: number[]; filters: string[] }

/** Whole-table tools the page's Tools menu runs. */
export type CsvTool =
  | 'dedupe'
  | 'remove-empty'
  | 'trim-all'
  | 'transpose'
  | 'promote-header'
  | 'demote-header'
  | 'row-numbers'

export type CsvGridHandle = {
  tool: (tool: CsvTool) => void
  find: () => void
  toggleFilter: () => void
  undo: () => void
  focus: () => void
}

const HISTORY_LIMIT = 100

const ARROWS: Record<string, [number, number]> = {
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1]
}

function shortcut(key: string, shift = false): string {
  if (isMac()) return `${shift ? '⇧' : ''}⌘${key}`
  return `${modSymbol()}+${shift ? 'Shift+' : ''}${key}`
}

function plural(count: number, noun: string): string {
  return `${count.toLocaleString()} ${noun}${count === 1 ? '' : 's'}`
}

export function CsvEditor({
  content,
  onChange,
  active = false,
  readOnly = false,
  variant = 'embed',
  storageKey,
  lockHint,
  ref
}: {
  content: string
  onChange: (value: string) => void
  /** Focus the grid whenever this turns true. Only the full CSV page passes it. */
  active?: boolean
  readOnly?: boolean
  /** `page` adds the header menus, the filter row, and the status line. */
  variant?: 'page' | 'embed'
  /** Remembers column widths under this key (a page id). */
  storageKey?: string
  /** Shown when someone tries to edit a read-only grid. */
  lockHint?: string
  ref?: React.Ref<CsvGridHandle>
}): React.JSX.Element {
  const page = variant === 'page'
  const [rows, setRows] = useState<Grid>(() => gridFrom(content))
  const measure = useMemo(() => gridMeasure(), [])
  const [widths, setWidths] = useState<number[]>(() =>
    resolveWidths(loadWidths(storageKey), rows, measure)
  )
  const [filters, setFilters] = useState<string[]>([])
  const [filterOpen, setFilterOpen] = useState(false)
  const [view, setView] = useState<GridView>(null)
  const [sel, setSel] = useState<Sel>(() => cellSel(rows.length > 1 ? 1 : 0, 0))
  const [editing, setEditing] = useState<Edit | null>(null)
  const [fill, setFill] = useState<{ r: number; c: number } | null>(null)
  const [find, setFind] = useState<FindState>({
    open: false,
    query: '',
    replace: '',
    caseSensitive: false,
    replaceOpen: false
  })
  const [box, setBox] = useState({ top: 0, left: 0, width: 800, height: 400 })
  const [menuColumn, setMenuColumn] = useState<number | null>(null)
  const [contextAt, setContextAt] = useState<{ zone: 'cell' | 'row' | 'head'; c: number }>({
    zone: 'cell',
    c: 0
  })
  const [splitAt, setSplitAt] = useState<number | null>(null)

  const latest = useRef<{
    runTool: (tool: CsvTool) => void
    openFind: () => void
    toggleFilter: () => void
    undo: () => void
    finishEdit: typeof finishEdit
    applyFill: typeof applyFill
  }>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const editRef = useRef<Edit | null>(null)
  const dragRef = useRef<{ anchor: Sel; mode: 'cell' | 'row' | 'col' } | null>(null)
  const revealRef = useRef(false)
  const sizedRef = useRef(loadWidths(storageKey).length > 0)
  const history = useRef<{ past: Snapshot[]; future: Snapshot[] }>({ past: [], future: [] })
  const pending = useRef<Grid | null>(null)
  const flushTimer = useRef<number | null>(null)
  const changeRef = useRef(onChange)
  const [echo] = useState(() => createEchoGuard(content))

  useLayoutEffect(() => {
    changeRef.current = onChange
  })

  const colCount = rows[0]?.length ?? 1
  const shown = view ? view.length : rows.length
  const bounds = normalize(sel)
  const offsets = useMemo(() => offsetsOf(widths), [widths])
  const gutter = gutterWidth(rows.length)
  const headHeight = HEADER_HEIGHT + (filterOpen ? FILTER_HEIGHT : 0)
  const parsedFilters = useMemo(() => filters.map((text) => parseFilter(text ?? '')), [filters])
  const filtered = parsedFilters.some(Boolean)

  // Serialising a big table takes a while, so it runs after the frame that shows the edit.
  const flush = (): void => {
    if (flushTimer.current !== null) {
      window.clearTimeout(flushTimer.current)
      flushTimer.current = null
    }
    const next = pending.current
    if (!next) return
    pending.current = null
    const text = serializeCsv(next)
    echo.sent(text)
    changeRef.current(text)
  }
  const flushRef = useRef(flush)
  useLayoutEffect(() => {
    flushRef.current = flush
  })

  const schedule = (next: Grid): void => {
    pending.current = next
    if (flushTimer.current !== null) return
    flushTimer.current = window.setTimeout(() => {
      flushTimer.current = null
      flushRef.current()
    }, 16)
  }

  useEffect(
    () => () => {
      flushRef.current()
    },
    []
  )

  useEffect(() => {
    if (echo.isEcho(content)) return
    echo.reset(content)
    pending.current = null
    const next = gridFrom(content)
    history.current = { past: [], future: [] }
    editRef.current = null
    setEditing(null)
    setRows(next)
    setWidths((current) =>
      current.length === (next[0]?.length ?? 0)
        ? current
        : resolveWidths(loadWidths(storageKey), next, measure)
    )
    setFilters((current) => (current.length > (next[0]?.length ?? 0) ? [] : current))
    setView((current) => (current ? null : current))
    setSel((current) => clampSel(current, next.length, next[0]?.length ?? 1))
  }, [content, echo, measure, storageKey])

  // A filter set before an outside change still applies to the new rows.
  useEffect(() => {
    setView(filterRows(rows, parsedFilters))
    // Rows are read when filters change; edits refilter themselves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parsedFilters])

  useEffect(() => {
    if (!sizedRef.current) return
    saveWidths(storageKey, widths)
  }, [storageKey, widths])

  const focusGrid = (): void => rootRef.current?.focus({ preventScroll: true })

  const hint = (): void => {
    if (lockHint) toast(lockHint, { id: 'csv-lock-hint' })
  }

  /** The view for `next`; `keep` lists grid rows that stay shown even when no filter matches. */
  const viewFor = (next: Grid, list: Array<ColumnFilter | null>, keep: number[] = []): GridView => {
    const base = filterRows(next, list)
    if (!base || keep.length === 0) return base
    const merged = new Set(base)
    for (const r of keep) if (r > 0 && r < next.length) merged.add(r)
    return [...merged].sort((a, b) => a - b)
  }

  type CommitOptions = {
    widths?: number[]
    filters?: string[]
    /** Rows moved, came, or went: work out the view again. */
    refilter?: boolean
    keep?: number[]
  }

  /** Records an edit for undo and saves it. False when nothing changed. */
  const commit = (next: Grid, options: CommitOptions = {}): boolean => {
    const nextWidths = options.widths ?? widths
    const nextFilters = options.filters ?? filters
    if (next === rows && nextWidths === widths && nextFilters === filters) return false
    if (readOnly) {
      hint()
      return false
    }
    history.current.past.push({ rows, widths, filters })
    if (history.current.past.length > HISTORY_LIMIT) history.current.past.shift()
    history.current.future = []
    setRows(next)
    if (nextWidths !== widths) setWidths(nextWidths)
    if (nextFilters !== filters) setFilters(nextFilters)
    const list =
      nextFilters === filters ? parsedFilters : nextFilters.map((t) => parseFilter(t ?? ''))
    if (options.refilter || nextFilters !== filters || (view && next.length !== rows.length)) {
      setView(viewFor(next, list, options.keep))
    }
    if (next !== rows) schedule(next)
    return true
  }

  const restore = (snap: Snapshot, into: 'past' | 'future'): void => {
    history.current[into].push({ rows, widths, filters })
    setRows(snap.rows)
    setWidths(snap.widths)
    setFilters(snap.filters)
    setView(
      viewFor(
        snap.rows,
        snap.filters.map((t) => parseFilter(t ?? ''))
      )
    )
    setSel((current) => clampSel(current, snap.rows.length, snap.rows[0]?.length ?? 1))
    if (snap.rows !== rows) schedule(snap.rows)
  }

  const finishEdit = (save: boolean, step: [number, number] | null, refocus: boolean): void => {
    const current = editRef.current
    if (!current) return
    editRef.current = null
    setEditing(null)
    const r = gridRow(view, current.r)
    if (save && r >= 0 && (rows[r]?.[current.c] ?? '') !== current.value) {
      commit(setCell(rows, r, current.c, current.value))
    }
    if (step) {
      revealRef.current = true
      setSel(stepSel(cellSel(current.r, current.c), step[0], step[1], shown, colCount))
    }
    if (refocus) focusGrid()
  }
  const undo = (): void => {
    if (readOnly) return
    finishEdit(true, null, false)
    const prev = history.current.past.pop()
    if (prev) restore(prev, 'future')
  }

  const redo = (): void => {
    if (readOnly) return
    const next = history.current.future.pop()
    if (next) restore(next, 'past')
  }

  const startEdit = (r: number, c: number, value: string): void => {
    if (readOnly) {
      hint()
      return
    }
    const next = { r, c, value }
    editRef.current = next
    setEditing(next)
    setSel(cellSel(r, c))
    revealRef.current = true
  }

  const moveTo = (next: Sel): void => {
    revealRef.current = true
    setSel(next)
  }

  /** Columns a column command acts on: the selection when `c` is in it, else just `c`. */
  const columnsFor = (c: number): [number, number] =>
    c >= bounds.c0 && c <= bounds.c1 ? [bounds.c0, bounds.c1] : [c, c]

  /** Grid rows under the header that column commands touch: the shown ones. */
  const bodyRows = (): number[] | null => (view ? view.slice(1) : null)

  const selectedGridRows = (): number[] => gridRows(view, bounds.r0, bounds.r1)

  const columnEdit = (edit: (grid: Grid) => Grid, then?: (origins: number[]) => void): void => {
    const next = edit(rows)
    if (next === rows) return
    const origins = ops.columnOrigins(colCount, edit)
    const nextWidths = ops
      .remapColumns(widths, origins, 120)
      .map((width, index) =>
        origins[index] >= 0 ? width : fitColumn(next, index, measure, { rows: 200, max: 360 })
      )
    commit(next, {
      widths: nextWidths,
      filters: filters.length > 0 ? ops.remapColumns(filters, origins, '') : filters
    })
    then?.(origins)
  }

  /** Edits that reshape the whole table drop filters and size columns again. */
  const reshape = (next: Grid): boolean => {
    if (next === rows) return false
    const done = commit(next, {
      widths: resolveWidths([], next, measure),
      filters: [],
      refilter: true
    })
    if (done) setSel((current) => clampSel(current, next.length, next[0]?.length ?? 1))
    return done
  }

  const insertColumns = (at: number): void => {
    columnEdit(
      (grid) => ops.insertColumns(grid, at),
      () => moveTo({ r0: 0, c0: at, r1: Math.max(0, shown - 1), c1: at })
    )
  }

  const deleteColumns = (c0: number, c1: number): void => {
    if (c1 - c0 + 1 >= colCount) {
      toast('A table keeps at least one column.')
      return
    }
    columnEdit(
      (grid) => ops.deleteColumns(grid, c0, c1),
      () => {
        const c = Math.min(c0, colCount - (c1 - c0 + 1) - 1)
        setSel(cellSel(bounds.r0, Math.max(0, c)))
      }
    )
  }

  const duplicateColumns = (c0: number, c1: number): void => {
    const span = c1 - c0 + 1
    columnEdit(
      (grid) => ops.duplicateColumns(grid, c0, c1),
      () => moveTo({ ...bounds, c0: c1 + 1, c1: c1 + span })
    )
  }

  const moveColumns = (c0: number, c1: number, delta: -1 | 1): void => {
    columnEdit(
      (grid) => ops.moveColumns(grid, c0, c1, delta),
      () => moveTo({ ...bounds, c0: c0 + delta, c1: c1 + delta })
    )
  }

  const sortBy = (c: number, direction: 'asc' | 'desc'): void => {
    const next = ops.sortRows(rows, c, direction)
    if (next === rows) {
      toast('Already in that order.')
      return
    }
    commit(next, { refilter: true })
  }

  const splitColumn = (c: number, delimiter: string): void => {
    const next = ops.splitColumn(rows, c, delimiter)
    if (next === rows) {
      toast('No cell in that column holds the delimiter.')
      return
    }
    const added = (next[0]?.length ?? 0) - colCount
    const origins = ops.splitOrigins(colCount, c, added + 1)
    commit(next, {
      widths: ops
        .remapColumns(widths, origins, 120)
        .map((width, index) =>
          origins[index] >= 0 ? width : fitColumn(next, index, measure, { rows: 200, max: 360 })
        ),
      filters: filters.length > 0 ? ops.remapColumns(filters, origins, '') : filters
    })
  }

  const fitWidth = (c0: number, c1: number): void => {
    let next = widths
    for (let c = c0; c <= c1; c += 1) next = withWidth(next, c, fitColumn(rows, c, measure))
    sizedRef.current = true
    setWidths(next)
  }

  const insertRows = (before: number, count: number): void => {
    const next = ops.insertRows(rows, before, count)
    const at = Math.max(1, Math.min(before, rows.length))
    const keep = Array.from({ length: count }, (_, index) => at + index)
    if (!commit(next, { refilter: true, keep })) return
    const shownAt = view ? (viewFor(next, parsedFilters, keep)?.indexOf(at) ?? at) : at
    moveTo({ r0: shownAt, c0: bounds.c0, r1: shownAt + count - 1, c1: bounds.c1 })
  }

  const insertRowsAbove = (): void => {
    const r0 = Math.max(1, bounds.r0)
    insertRows(gridRow(view, r0), Math.max(1, bounds.r1 - r0 + 1))
  }

  const insertRowsBelow = (): void => {
    const r0 = Math.max(1, bounds.r0)
    insertRows(gridRow(view, bounds.r1) + 1, Math.max(1, bounds.r1 - r0 + 1))
  }

  const deleteRows = (): void => {
    const picked = selectedGridRows().filter((r) => r > 0)
    if (picked.length === 0) return
    const next = ops.deleteRows(rows, picked)
    if (!commit(next, { refilter: true })) return
    const nextShown = view ? (viewFor(next, parsedFilters)?.length ?? 1) : next.length
    const r = Math.max(nextShown > 1 ? 1 : 0, Math.min(Math.max(1, bounds.r0), nextShown - 1))
    setSel(cellSel(r, bounds.c0))
  }

  const duplicateRows = (): void => {
    const picked = selectedGridRows().filter((r) => r > 0)
    if (picked.length === 0) return
    const next = ops.duplicateRows(rows, picked)
    const at = Math.max(...picked) + 1
    const keep = picked.map((_, index) => at + index)
    if (!commit(next, { refilter: true, keep })) return
    const shownAt = view ? (viewFor(next, parsedFilters, keep)?.indexOf(at) ?? at) : at
    moveTo({ r0: shownAt, c0: bounds.c0, r1: shownAt + picked.length - 1, c1: bounds.c1 })
  }

  const moveRows = (delta: -1 | 1): void => {
    const r0 = Math.max(1, bounds.r0)
    const r1 = bounds.r1
    if (r1 < 1) return
    if (delta < 0 && r0 <= 1) return
    if (delta > 0 && r1 >= shown - 1) return
    const picked = gridRows(view, r0, r1)
    const before = delta < 0 ? gridRow(view, r0 - 1) : gridRow(view, r1 + 1) + 1
    if (!commit(ops.moveRows(rows, picked, before), { refilter: true })) return
    moveTo({ r0: r0 + delta, c0: bounds.c0, r1: r1 + delta, c1: bounds.c1 })
  }

  const copySelection = (): void => {
    navigator.clipboard
      .writeText(selectionText(rows, bounds, view))
      .catch((cause) => showError(errorText(cause, 'Could not copy the cells')))
  }

  const clearSelection = (): void => {
    commit(ops.clearCells(rows, selectedGridRows(), bounds.c0, bounds.c1))
  }

  const cutSelection = (): void => {
    if (readOnly) {
      hint()
      return
    }
    copySelection()
    clearSelection()
  }

  const pasteAtSelection = async (): Promise<void> => {
    if (readOnly) {
      hint()
      return
    }
    let text: string
    try {
      text = await navigator.clipboard.readText()
    } catch (cause) {
      showError(errorText(cause, 'Could not read the clipboard'))
      return
    }
    const block = parseClipboardGrid(text)
    if (block.length === 0) return
    const targets = gridRows(view, bounds.r0, shown - 1)
    const result = ops.pasteBlock(rows, targets, bounds.c0, block, !view)
    if (result.rows === 0) return
    const appended = result.grid.length - rows.length
    const widened = (result.grid[0]?.length ?? 0) - colCount
    const nextWidths =
      widened > 0
        ? [
            ...widths,
            ...Array.from({ length: widened }, (_, i) =>
              fitColumn(result.grid, colCount + i, measure, { rows: 200, max: 360 })
            )
          ]
        : widths
    commit(result.grid, { widths: nextWidths, refilter: appended > 0 })
    moveTo({
      r0: bounds.r0,
      c0: bounds.c0,
      r1: bounds.r0 + result.rows - 1,
      c1: bounds.c0 + result.columns - 1
    })
    if (result.clipped > 0) {
      toast(`${plural(result.clipped, 'line')} not pasted: the filter hides the rows below.`)
    }
  }

  const selectAll = (): void =>
    setSel({ r0: 0, c0: 0, r1: Math.max(0, shown - 1), c1: colCount - 1 })

  const selectColumns = (c0: number, c1: number): void =>
    setSel({ r0: 0, c0, r1: Math.max(0, shown - 1), c1 })

  const filterBy = (c: number, text: string): void => {
    setFilterOpen(true)
    setFilters((current) => {
      const next = [...current]
      while (next.length < colCount) next.push('')
      next[c] = text
      return next
    })
  }

  const closeFilters = (): void => {
    setFilterOpen(false)
    if (filters.some((text) => text?.trim())) setFilters([])
    setSel((current) => {
      const r = gridRow(view, normalize(current).r0)
      return cellSel(Math.max(0, r), normalize(current).c0)
    })
  }

  const toggleFilter = (): void => {
    if (filterOpen) closeFilters()
    else {
      setFilterOpen(true)
      window.requestAnimationFrame(() => {
        rootRef.current
          ?.querySelector<HTMLInputElement>(`[data-filter="${bounds.c0}"]`)
          ?.focus({ preventScroll: true })
      })
    }
  }

  /** Rows went but the columns stayed: keep widths and filters. */
  const reshapeRows = (next: Grid): boolean => {
    if (next === rows) return false
    const done = commit(next, { refilter: true })
    if (done) setSel((current) => clampSel(current, next.length, next[0]?.length ?? 1))
    return done
  }
  const runTool = (tool: CsvTool): void => {
    if (readOnly) {
      hint()
      return
    }
    finishEdit(true, null, false)
    let message = ''
    if (tool === 'dedupe') {
      const result = ops.removeDuplicateRows(rows)
      if (!reshapeRows(result.grid)) message = 'No duplicate rows.'
      else message = `Removed ${plural(result.removed, 'duplicate row')}.`
    } else if (tool === 'remove-empty') {
      const result = ops.removeEmpty(rows)
      if (!reshape(result.grid)) message = 'No empty rows or columns.'
      else {
        const parts = [
          result.rows > 0 ? plural(result.rows, 'empty row') : '',
          result.columns > 0 ? plural(result.columns, 'empty column') : ''
        ].filter(Boolean)
        message = `Removed ${parts.join(' and ')}.`
      }
    } else if (tool === 'trim-all') {
      const result = ops.trimAll(rows)
      if (!commit(result.grid)) message = 'No spaces to trim.'
      else message = `Trimmed ${plural(result.changed, 'cell')}.`
    } else if (tool === 'transpose') {
      if (reshape(ops.transpose(rows))) message = 'Transposed the table.'
    } else if (tool === 'promote-header') {
      if (reshape(ops.promoteHeader(rows))) message = 'The first row is now the header.'
    } else if (tool === 'demote-header') {
      if (reshape(ops.demoteHeader(rows))) message = 'The header is now the first row.'
    } else if (tool === 'row-numbers') {
      if (reshape(ops.addRowNumbers(rows))) message = 'Added a row column.'
    }
    if (!message) return
    const changed = !/^No |^Already/.test(message)
    toast(message, changed ? { action: { label: 'Undo', onClick: () => undo() } } : undefined)
    focusGrid()
  }

  // Find
  const deferredQuery = useDeferredValue(find.open ? find.query : '')
  const findOptions = useMemo(() => ({ caseSensitive: find.caseSensitive }), [find.caseSensitive])
  const matches = useMemo(
    () => findMatches(rows, view, deferredQuery, findOptions),
    [deferredQuery, findOptions, rows, view]
  )
  const findRe = useMemo(
    () => findPattern(deferredQuery, findOptions),
    [deferredQuery, findOptions]
  )
  const activeIndex = bounds.r0 * colCount + bounds.c0
  const currentMatch = useMemo(() => {
    const at = nextMatch(matches, activeIndex)
    return at >= 0 && matches[at] === activeIndex ? at + 1 : 0
  }, [activeIndex, matches])

  const stepFind = (back: boolean): void => {
    if (matches.length === 0) return
    const at = nextMatch(matches, back ? activeIndex : activeIndex + 1, back)
    const index = matches[at]
    moveTo(cellSel(Math.floor(index / colCount), index % colCount))
  }

  const replaceOne = (): void => {
    if (readOnly || !find.query) return
    const r = gridRow(view, bounds.r0)
    const cell = rows[r]?.[bounds.c0] ?? ''
    const next = replaceInCell(cell, find.query, find.replace, findOptions)
    if (currentMatch > 0 && next !== cell) commit(setCell(rows, r, bounds.c0, next))
    stepFind(false)
  }

  const replaceAll = (): void => {
    if (readOnly || !find.query) return
    const result = replaceEverywhere(rows, view, find.query, find.replace, findOptions)
    if (result.cells === 0) {
      toast('Nothing to replace.')
      return
    }
    commit(result.grid)
    toast(`Replaced in ${plural(result.cells, 'cell')}.`, {
      action: { label: 'Undo', onClick: () => undo() }
    })
  }

  const openFind = (): void => {
    const selected = rows[gridRow(view, bounds.r0)]?.[bounds.c0] ?? ''
    setFind((current) => ({
      ...current,
      open: true,
      query:
        current.open || !selected || selected.includes('\n')
          ? current.query
          : current.query || selected
    }))
    window.requestAnimationFrame(() => {
      const input = rootRef.current?.querySelector<HTMLInputElement>(
        'input[aria-label="Find in table"]'
      )
      input?.focus()
      input?.select()
    })
  }

  const closeFind = (): void => {
    setFind((current) => ({ ...current, open: false }))
    focusGrid()
  }

  useImperativeHandle(ref, () => ({
    tool: (tool) => latest.current?.runTool(tool),
    find: () => latest.current?.openFind(),
    toggleFilter: () => latest.current?.toggleFilter(),
    undo: () => latest.current?.undo(),
    focus: () => rootRef.current?.focus({ preventScroll: true })
  }))

  // Menus are plain data; `runMenu` does what an item's id says.
  const columnMenu = (c: number): MenuEntry[] => {
    const [c0, c1] = columnsFor(c)
    const many = c1 > c0
    const noun = many ? 'columns' : 'column'
    const edit = !readOnly
    const entries: MenuEntry[] = [
      { id: `sort-asc:${c}`, label: 'Sort A → Z', icon: ArrowDownAZ, disabled: !edit },
      { id: `sort-desc:${c}`, label: 'Sort Z → A', icon: ArrowUpZA, disabled: !edit }
    ]
    if (page) entries.push({ id: `filter:${c}`, label: 'Filter…', icon: Filter })
    entries.push('separator')
    if (edit) {
      entries.push(
        { id: `rename:${c}`, label: 'Rename', disabled: many },
        { id: `insert-left:${c}`, label: 'Insert left' },
        { id: `insert-right:${c}`, label: 'Insert right' },
        { id: `duplicate:${c}`, label: `Duplicate ${noun}` },
        {
          label: 'Move',
          items: [
            { id: `move-left:${c}`, label: 'Left', disabled: c0 === 0, shortcut: '⌥⇧←' },
            {
              id: `move-right:${c}`,
              label: 'Right',
              disabled: c1 >= colCount - 1,
              shortcut: '⌥⇧→'
            }
          ]
        },
        'separator',
        { id: `fill-down:${c}`, label: 'Fill down' },
        { id: `trim:${c}`, label: 'Trim spaces' },
        {
          label: 'Change case',
          items: [
            { id: `case-upper:${c}`, label: 'UPPERCASE' },
            { id: `case-lower:${c}`, label: 'lowercase' },
            { id: `case-title:${c}`, label: 'Title Case' }
          ]
        },
        { id: `split:${c}`, label: 'Split by…', disabled: many },
        'separator'
      )
    }
    entries.push(
      { id: `fit:${c}`, label: 'Fit width' },
      { id: `copy-columns:${c}`, label: `Copy ${noun}`, icon: Copy }
    )
    if (edit) {
      entries.push(
        'separator',
        { id: `clear-columns:${c}`, label: `Clear ${noun}` },
        { id: `delete-columns:${c}`, label: `Delete ${noun}`, icon: Trash2, destructive: true }
      )
    }
    if (readOnly && lockHint) {
      entries.push('separator', { id: 'locked', label: lockHint, icon: Lock, disabled: true })
    }
    return entries
  }

  const rowMenu = (): MenuEntry[] => {
    const r0 = Math.max(1, bounds.r0)
    const count = Math.max(1, bounds.r1 - r0 + 1)
    const noun = count > 1 ? `${count} rows` : 'row'
    const edit = !readOnly && bounds.r1 >= 1
    const entries: MenuEntry[] = []
    if (edit) {
      entries.push(
        { id: 'rows-above', label: 'Insert above' },
        { id: 'rows-below', label: 'Insert below' },
        { id: 'rows-duplicate', label: `Duplicate ${noun}` },
        { id: 'rows-up', label: 'Move up', disabled: r0 <= 1, shortcut: '⌥⇧↑' },
        { id: 'rows-down', label: 'Move down', disabled: bounds.r1 >= shown - 1, shortcut: '⌥⇧↓' },
        'separator'
      )
    }
    entries.push({ id: 'copy', label: 'Copy', icon: Copy, shortcut: shortcut('C') })
    if (edit) {
      entries.push({ id: 'clear', label: 'Clear', shortcut: '⌫' }, 'separator', {
        id: 'rows-delete',
        label: `Delete ${noun}`,
        icon: Trash2,
        destructive: true
      })
    }
    return entries
  }

  const cellMenu = (): MenuEntry[] => {
    const edit = !readOnly
    const c = bounds.c0
    const entries: MenuEntry[] = []
    if (edit) entries.push({ id: 'cut', label: 'Cut', icon: Scissors, shortcut: shortcut('X') })
    entries.push({ id: 'copy', label: 'Copy', icon: Copy, shortcut: shortcut('C') })
    if (edit) {
      entries.push(
        { id: 'paste', label: 'Paste', icon: ClipboardPaste, shortcut: shortcut('V') },
        { id: 'clear', label: 'Clear', shortcut: '⌫' },
        'separator',
        { id: 'rows-above', label: 'Insert row above' },
        { id: 'rows-below', label: 'Insert row below' },
        { id: `insert-left:${c}`, label: 'Insert column left' },
        { id: `insert-right:${bounds.c1}`, label: 'Insert column right' },
        'separator',
        { id: `sort-asc:${c}`, label: 'Sort A → Z', icon: ArrowDownAZ },
        { id: `sort-desc:${c}`, label: 'Sort Z → A', icon: ArrowUpZA }
      )
    }
    if (page && bounds.r0 > 0) {
      entries.push({ id: `filter-value:${c}`, label: 'Filter by this value', icon: Filter })
    }
    entries.push('separator')
    if (edit && bounds.r1 >= 1) {
      entries.push(
        { id: 'rows-delete', label: 'Delete row', destructive: true },
        { id: `delete-columns:${c}`, label: 'Delete column', destructive: true },
        'separator'
      )
    }
    entries.push({ id: 'select-all', label: 'Select all', shortcut: shortcut('A') })
    return entries
  }

  const runMenu = (id: string): void => {
    const [action, arg] = id.split(':')
    const c = Number(arg ?? bounds.c0)
    const [c0, c1] = columnsFor(c)
    const scope = bodyRows()
    switch (action) {
      case 'sort-asc':
        return sortBy(c, 'asc')
      case 'sort-desc':
        return sortBy(c, 'desc')
      case 'filter':
        setFilterOpen(true)
        window.requestAnimationFrame(() =>
          rootRef.current?.querySelector<HTMLInputElement>(`[data-filter="${c}"]`)?.focus()
        )
        return
      case 'filter-value':
        return filterBy(c, `=${rows[gridRow(view, bounds.r0)]?.[c] ?? ''}`)
      case 'rename':
        return startEdit(0, c, rows[0]?.[c] ?? '')
      case 'insert-left':
        return insertColumns(c0)
      case 'insert-right':
        return insertColumns(c1 + 1)
      case 'duplicate':
        return duplicateColumns(c0, c1)
      case 'move-left':
        return moveColumns(c0, c1, -1)
      case 'move-right':
        return moveColumns(c0, c1, 1)
      case 'fill-down':
        if (!commit(ops.fillDown(rows, c0, c1, scope))) toast('No blank cells to fill.')
        return
      case 'trim':
        if (!commit(ops.trimColumns(rows, c0, c1, scope))) toast('No spaces to trim.')
        return
      case 'case-upper':
      case 'case-lower':
      case 'case-title':
        commit(ops.changeCase(rows, c0, c1, action.slice(5) as ops.CaseMode, scope))
        return
      case 'split':
        return setSplitAt(c)
      case 'fit':
        return fitWidth(c0, c1)
      case 'copy-columns':
        navigator.clipboard
          .writeText(selectionText(rows, { r0: 0, c0, r1: shown - 1, c1 }, view))
          .catch((cause) => showError(errorText(cause, 'Could not copy')))
        return
      case 'clear-columns':
        commit(ops.clearColumns(rows, c0, c1, scope))
        return
      case 'delete-columns':
        return deleteColumns(c0, c1)
      case 'rows-above':
        return insertRowsAbove()
      case 'rows-below':
        return insertRowsBelow()
      case 'rows-duplicate':
        return duplicateRows()
      case 'rows-up':
        return moveRows(-1)
      case 'rows-down':
        return moveRows(1)
      case 'rows-delete':
        return deleteRows()
      case 'cut':
        return cutSelection()
      case 'copy':
        return copySelection()
      case 'paste':
        return void pasteAtSelection()
      case 'clear':
        return clearSelection()
      case 'select-all':
        return selectAll()
    }
  }

  // Pointer
  const pointAt = (
    clientX: number,
    clientY: number
  ): { zone: 'corner' | 'head' | 'filter' | 'gutter' | 'cell'; r: number; c: number } => {
    const el = scrollRef.current
    if (!el) return { zone: 'cell', r: 0, c: 0 }
    const rect = el.getBoundingClientRect()
    const x = clientX - rect.left
    const y = clientY - rect.top
    const c = columnAt(offsets, x - gutter + el.scrollLeft)
    let r: number
    let zone: 'corner' | 'head' | 'filter' | 'gutter' | 'cell'
    if (y < HEADER_HEIGHT) {
      r = 0
      zone = x < gutter ? 'corner' : 'head'
    } else if (y < headHeight) {
      r = 0
      zone = 'filter'
    } else {
      const body = Math.floor((y - headHeight + el.scrollTop) / ROW_HEIGHT)
      r = Math.max(1, Math.min(shown - 1, body + 1))
      if (shown <= 1) r = 0
      zone = x < gutter ? 'gutter' : 'cell'
    }
    return { zone, r, c }
  }

  const onPointerDown = (event: React.MouseEvent<HTMLDivElement>): void => {
    const target = event.target as HTMLElement
    if (target.closest('input, button, [data-resize]')) return
    if (event.button !== 0) return
    if (target.dataset.handle === 'fill') {
      startFill(event)
      return
    }
    event.preventDefault()
    if (editRef.current) finishEdit(true, null, false)
    focusGrid()
    const selection = window.getSelection()
    if (selection && !selection.isCollapsed) selection.removeAllRanges()
    const at = pointAt(event.clientX, event.clientY)
    const lastR = Math.max(0, shown - 1)
    const lastC = colCount - 1
    if (at.zone === 'filter') return
    if (at.zone === 'corner') {
      selectAll()
      return
    }
    if (at.zone === 'gutter') {
      const next = event.shiftKey
        ? { r0: sel.r0, c0: 0, r1: at.r, c1: lastC }
        : { r0: at.r, c0: 0, r1: at.r, c1: lastC }
      setSel(next)
      dragRef.current = { anchor: next, mode: 'row' }
      return
    }
    if (at.zone === 'head' && page && !event.altKey) {
      const next = event.shiftKey
        ? { r0: 0, c0: sel.c0, r1: lastR, c1: at.c }
        : { r0: 0, c0: at.c, r1: lastR, c1: at.c }
      setSel(next)
      dragRef.current = { anchor: next, mode: 'col' }
      return
    }
    const next = event.shiftKey ? { ...sel, r1: at.r, c1: at.c } : cellSel(at.r, at.c)
    setSel(next)
    dragRef.current = { anchor: next, mode: 'cell' }
  }

  const onDoubleClick = (event: React.MouseEvent<HTMLDivElement>): void => {
    const target = event.target as HTMLElement
    if (target.closest('input, button, [data-resize]')) return
    const at = pointAt(event.clientX, event.clientY)
    if (at.zone === 'cell' || at.zone === 'head') {
      startEdit(at.r, at.c, rows[gridRow(view, at.r)]?.[at.c] ?? '')
    }
  }

  const startFill = (event: React.MouseEvent): void => {
    event.preventDefault()
    event.stopPropagation()
    const source = normalize(sel)
    let target: { r: number; c: number } | null = null
    const onMove = (move: MouseEvent): void => {
      const at = pointAt(move.clientX, move.clientY)
      const down = at.r - source.r1
      const right = at.c - source.c1
      if (down <= 0 && right <= 0) target = null
      else if (down >= right) target = { r: at.r, c: source.c1 }
      else target = { r: source.r1, c: at.c }
      setFill(target)
    }
    const onUp = (): void => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      setFill(null)
      if (!target) return
      const from = {
        rows: gridRows(view, Math.max(1, source.r0), source.r1),
        c0: source.c0,
        c1: source.c1
      }
      if (from.rows.length === 0) return
      const dest =
        target.r > source.r1
          ? { rows: gridRows(view, source.r1 + 1, target.r), c0: source.c0, c1: source.c1 }
          : { rows: from.rows, c0: source.c1 + 1, c1: target.c }
      latest.current?.applyFill(from, dest, {
        r0: source.r0,
        c0: source.c0,
        r1: Math.max(source.r1, target.r),
        c1: Math.max(source.c1, target.c)
      })
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const applyFill = (
    from: { rows: number[]; c0: number; c1: number },
    dest: { rows: number[]; c0: number; c1: number },
    after: Sel
  ): void => {
    commit(ops.fillRange(rows, from, dest))
    setSel(after)
  }

  const startResize = (event: React.MouseEvent, c: number): void => {
    event.preventDefault()
    event.stopPropagation()
    const startX = event.clientX
    const start = widths[c] ?? 120
    const onMove = (move: MouseEvent): void => {
      sizedRef.current = true
      setWidths((current) => withWidth(current, c, start + move.clientX - startX))
    }
    const onUp = (): void => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const onContextMenu = (event: React.MouseEvent): void => {
    const target = event.target as HTMLElement
    if (target.closest('input')) {
      event.stopPropagation()
      return
    }
    if (editRef.current) finishEdit(true, null, false)
    const at = pointAt(event.clientX, event.clientY)
    if (at.zone === 'filter' || at.zone === 'corner') {
      setContextAt({ zone: 'cell', c: bounds.c0 })
      return
    }
    const inside = at.r >= bounds.r0 && at.r <= bounds.r1 && at.c >= bounds.c0 && at.c <= bounds.c1
    if (at.zone === 'gutter') {
      if (!inside || bounds.c0 !== 0 || bounds.c1 !== colCount - 1) {
        setSel({ r0: at.r, c0: 0, r1: at.r, c1: colCount - 1 })
      }
      setContextAt({ zone: 'row', c: 0 })
    } else if (at.zone === 'head') {
      if (!(at.c >= bounds.c0 && at.c <= bounds.c1)) selectColumns(at.c, at.c)
      setContextAt({ zone: 'head', c: at.c })
    } else {
      if (!inside) setSel(cellSel(at.r, at.c))
      setContextAt({ zone: 'cell', c: at.c })
    }
  }

  // Keys only reach the grid while it has focus, so hidden tabs and embeds stay quiet.
  const onGridKey = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    if (event.target !== event.currentTarget || editRef.current) return
    const key = event.key
    const lower = key.toLowerCase()
    const mod = event.metaKey || event.ctrlKey
    const lastR = Math.max(0, shown - 1)
    const lastC = colCount - 1
    if (mod && !event.altKey && lower === 'c') {
      if (window.getSelection()?.toString()) return
      event.preventDefault()
      copySelection()
      return
    }
    if (mod && !event.altKey && lower === 'a') {
      event.preventDefault()
      selectAll()
      return
    }
    if (mod && !event.altKey && lower === 'f') {
      event.preventDefault()
      event.stopPropagation()
      openFind()
      return
    }
    if (mod && event.shiftKey && lower === 'l' && page) {
      event.preventDefault()
      toggleFilter()
      return
    }
    if (key === 'Escape' && find.open) {
      event.preventDefault()
      closeFind()
      return
    }
    if (key === 'F10' && event.shiftKey) {
      event.preventDefault()
      openContextAtSelection()
      return
    }
    if (key === 'ArrowDown' && event.altKey && !event.shiftKey && page) {
      event.preventDefault()
      setMenuColumn(bounds.c0)
      return
    }
    if (event.altKey && event.shiftKey && ARROWS[key]) {
      event.preventDefault()
      if (readOnly) return hint()
      if (key === 'ArrowUp') moveRows(-1)
      else if (key === 'ArrowDown') moveRows(1)
      else moveColumns(bounds.c0, bounds.c1, key === 'ArrowLeft' ? -1 : 1)
      return
    }
    const arrow = ARROWS[key]
    if (arrow && !event.altKey) {
      event.preventDefault()
      if (mod) {
        const edge = {
          ...sel,
          r1: arrow[0] < 0 ? 0 : arrow[0] > 0 ? lastR : sel.r1,
          c1: arrow[1] < 0 ? 0 : arrow[1] > 0 ? lastC : sel.c1
        }
        moveTo(event.shiftKey ? edge : cellSel(edge.r1, edge.c1))
        return
      }
      moveTo(stepSel(sel, arrow[0], arrow[1], shown, colCount, event.shiftKey))
      return
    }
    if (key === 'PageDown' || key === 'PageUp') {
      event.preventDefault()
      const jump = Math.max(1, Math.floor((box.height - headHeight) / ROW_HEIGHT) - 1)
      moveTo(stepSel(sel, key === 'PageDown' ? jump : -jump, 0, shown, colCount, event.shiftKey))
      return
    }
    if (key === 'Home' || key === 'End') {
      event.preventDefault()
      const c = key === 'Home' ? 0 : lastC
      const r = mod ? (key === 'Home' ? 0 : lastR) : sel.r1
      moveTo(event.shiftKey ? { ...sel, r1: r, c1: c } : cellSel(r, c))
      return
    }
    if (key === ' ' && event.shiftKey && !mod) {
      event.preventDefault()
      setSel({ r0: bounds.r0, c0: 0, r1: bounds.r1, c1: lastC })
      return
    }
    if (key === ' ' && event.ctrlKey && !event.metaKey) {
      event.preventDefault()
      selectColumns(bounds.c0, bounds.c1)
      return
    }
    if (mod && !event.altKey) {
      if (lower === 'v') {
        event.preventDefault()
        void pasteAtSelection()
      } else if (lower === 'x') {
        event.preventDefault()
        cutSelection()
      } else if (lower === 'z') {
        event.preventDefault()
        if (event.shiftKey) redo()
        else undo()
      } else if (lower === 'y') {
        event.preventDefault()
        redo()
      }
      return
    }
    if (event.altKey) return
    if (key === 'Backspace' || key === 'Delete') {
      event.preventDefault()
      if (readOnly) return hint()
      clearSelection()
      return
    }
    if (key === 'Enter' || key === 'F2') {
      event.preventDefault()
      if (key === 'Enter' && event.shiftKey) {
        moveTo(stepSel(sel, -1, 0, shown, colCount))
        return
      }
      startEdit(bounds.r0, bounds.c0, rows[gridRow(view, bounds.r0)]?.[bounds.c0] ?? '')
      return
    }
    if (key === 'Tab') {
      event.preventDefault()
      moveTo(stepSel(sel, 0, event.shiftKey ? -1 : 1, shown, colCount))
      return
    }
    if (key.length === 1 && !event.ctrlKey) {
      event.preventDefault()
      startEdit(bounds.r0, bounds.c0, key)
    }
  }

  const openContextAtSelection = (): void => {
    const el = scrollRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const x = rect.left + gutter + offsets[bounds.c0] - el.scrollLeft + 12
    const y =
      bounds.r0 === 0
        ? rect.top + HEADER_HEIGHT / 2
        : rect.top + headHeight + (bounds.r0 - 1) * ROW_HEIGHT - el.scrollTop + ROW_HEIGHT / 2
    el.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y })
    )
  }

  useLayoutEffect(() => {
    latest.current = { runTool, openFind, toggleFilter, undo, finishEdit, applyFill }
  })

  // Scroll box
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const measureBox = (): void =>
      setBox({
        top: el.scrollTop,
        left: el.scrollLeft,
        width: el.clientWidth,
        height: el.clientHeight
      })
    measureBox()
    const observer = new ResizeObserver(measureBox)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const onScroll = (): void => {
    const el = scrollRef.current
    if (!el) return
    setBox((current) =>
      current.top === el.scrollTop && current.left === el.scrollLeft
        ? current
        : { ...current, top: el.scrollTop, left: el.scrollLeft }
    )
  }

  useLayoutEffect(() => {
    if (!revealRef.current) return
    revealRef.current = false
    const el = scrollRef.current
    if (!el) return
    const r = sel.r1
    const c = Math.min(sel.c1, colCount - 1)
    if (r > 0) {
      const top = revealOffset(
        el.scrollTop,
        el.clientHeight - headHeight,
        (r - 1) * ROW_HEIGHT,
        ROW_HEIGHT
      )
      if (top !== el.scrollTop) el.scrollTop = top
    }
    const left = revealOffset(
      el.scrollLeft,
      el.clientWidth - gutter,
      offsets[c] ?? 0,
      (offsets[c + 1] ?? 0) - (offsets[c] ?? 0)
    )
    if (left !== el.scrollLeft) el.scrollLeft = left
  }, [colCount, gutter, headHeight, offsets, sel])

  useEffect(() => {
    const onMove = (event: MouseEvent): void => {
      const drag = dragRef.current
      if (!drag) return
      const at = pointAt(event.clientX, event.clientY)
      const el = scrollRef.current
      if (el) {
        const rect = el.getBoundingClientRect()
        if (event.clientY > rect.bottom - 8) el.scrollTop += ROW_HEIGHT
        else if (event.clientY < rect.top + headHeight + 4 && el.scrollTop > 0) {
          el.scrollTop -= ROW_HEIGHT
        }
      }
      const { anchor, mode } = drag
      if (mode === 'row') setSel({ ...anchor, r1: at.r, c1: colCount - 1 })
      else if (mode === 'col') setSel({ ...anchor, c1: at.c, r1: Math.max(0, shown - 1) })
      else setSel({ ...anchor, r1: at.r, c1: at.c })
    }
    const onUp = (): void => {
      dragRef.current = null
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
  })

  useEffect(() => {
    if (active) rootRef.current?.focus({ preventScroll: true })
  }, [active])

  // ⌘S, closing the window and quitting save a cell that is still being typed.
  useEffect(
    () =>
      onCommitOpenEdits(() => {
        const root = rootRef.current
        const focused = Boolean(root?.contains(document.activeElement))
        latest.current?.finishEdit(true, null, false)
        flushRef.current()
        if (focused) root?.focus({ preventScroll: true })
      }),
    []
  )

  // What to draw
  const bodyCount = Math.max(0, shown - 1)
  const [rowFrom, rowTo] = rowRange(box.top, box.height - headHeight, bodyCount)
  const [colFrom, colTo] = columnRange(offsets, box.left, box.width - gutter)
  const totalWidth = gutter + (offsets[offsets.length - 1] ?? 0)
  const totalHeight = headHeight + bodyCount * ROW_HEIGHT
  const wholeRows = bounds.c0 === 0 && bounds.c1 === colCount - 1
  const wholeColumns = bounds.r0 === 0 && bounds.r1 === shown - 1 && shown > 1

  const bodyRowsDrawn: React.JSX.Element[] = []
  for (let i = rowFrom; i < rowTo; i += 1) {
    const s = i + 1
    const r = gridRow(view, s)
    const cells = rows[r]
    if (!cells) continue
    const inRange = s >= bounds.r0 && s <= bounds.r1
    bodyRowsDrawn.push(
      <GridRow
        key={s}
        cells={cells}
        gridIndex={r}
        top={headHeight + i * ROW_HEIGHT}
        from={colFrom}
        to={colTo}
        offsets={offsets}
        gutter={gutter}
        selFrom={inRange ? bounds.c0 : -1}
        selTo={inRange ? bounds.c1 : -1}
        active={s === sel.r0 && !editing ? sel.c0 : -1}
        handle={!readOnly && !editing && s === bounds.r1 ? bounds.c1 : -1}
        rowSelected={inRange && wholeRows}
        find={findRe}
      />
    )
  }

  const header = rows[0] ?? []
  const headCells = Array.from({ length: Math.max(0, colTo - colFrom) }, (_, index) => {
    const c = colFrom + index
    const name = header[c] ?? ''
    const selected = c >= bounds.c0 && c <= bounds.c1 && bounds.r0 === 0
    const filterText = filters[c] ?? ''
    return (
      <div
        key={c}
        data-c={c}
        className={cn(
          'csv-head-cell group/head',
          selected && 'csv-cell-selected',
          wholeColumns && c >= bounds.c0 && c <= bounds.c1 && 'csv-head-selected',
          sel.r0 === 0 && sel.c0 === c && !editing && 'csv-cell-active'
        )}
        style={{ left: gutter + offsets[c], width: offsets[c + 1] - offsets[c] }}
        title={name || undefined}
      >
        <span className={cn('min-w-0 flex-1 truncate', !name && 'text-muted-foreground/60')}>
          {name || columnLabel(c)}
        </span>
        {parsedFilters[c] ? <Filter className="size-3 shrink-0 text-[var(--page-accent)]" /> : null}
        {page ? (
          <DropdownMenu
            open={menuColumn === c}
            onOpenChange={(open) => {
              setMenuColumn(open ? c : null)
              if (open && !(c >= bounds.c0 && c <= bounds.c1)) selectColumns(c, c)
            }}
          >
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                tabIndex={-1}
                aria-label={`Column menu for ${name || columnLabel(c)}`}
                className={cn('csv-head-menu', (menuColumn === c || selected) && 'opacity-100')}
                onMouseDown={(event) => event.stopPropagation()}
              >
                <ChevronDown className="size-3.5" />
              </button>
            </DropdownMenuTrigger>
            {menuColumn === c ? (
              <DropdownMenuContent
                align="start"
                className="w-52"
                onCloseAutoFocus={(event) => {
                  event.preventDefault()
                  focusGrid()
                }}
              >
                <GridMenuItems items={columnMenu(c)} kind="dropdown" onAction={runMenu} />
              </DropdownMenuContent>
            ) : null}
          </DropdownMenu>
        ) : null}
        <span
          data-resize=""
          className="csv-resize"
          onMouseDown={(event) => startResize(event, c)}
          onDoubleClick={(event) => {
            event.stopPropagation()
            fitWidth(c, c)
          }}
        />
        {filterOpen ? (
          <input
            data-filter={c}
            value={filterText}
            placeholder="Filter"
            aria-label={`Filter ${name || columnLabel(c)}`}
            title="Text to find, or =, !=, >, >=, <, <= a value"
            className="csv-filter-input"
            style={{ top: HEADER_HEIGHT }}
            onChange={(event) => {
              const value = event.target.value
              setFilters((current) => {
                const next = [...current]
                while (next.length < colCount) next.push('')
                next[c] = value
                return next
              })
              setSel((current) => cellSel(0, normalize(current).c0))
            }}
            onKeyDown={(event) => {
              event.stopPropagation()
              if (event.key === 'Escape') {
                event.preventDefault()
                if (filterText) {
                  setFilters((current) => current.map((text, index) => (index === c ? '' : text)))
                } else {
                  closeFilters()
                  focusGrid()
                }
              } else if (event.key === 'Enter' || event.key === 'ArrowDown') {
                event.preventDefault()
                setSel(cellSel(shown > 1 ? 1 : 0, c))
                focusGrid()
              }
            }}
          />
        ) : null}
      </div>
    )
  })

  const editor = editing ? (
    <input
      autoFocus
      value={editing.value}
      aria-label="Cell"
      className="csv-edit"
      style={{
        left: gutter + (offsets[editing.c] ?? 0),
        top: editing.r === 0 ? 0 : headHeight + (editing.r - 1) * ROW_HEIGHT,
        width: Math.max(widths[editing.c] ?? 120, 80),
        height: editing.r === 0 ? HEADER_HEIGHT : ROW_HEIGHT
      }}
      onChange={(event) => {
        const current = editRef.current
        if (!current) return
        const next = { ...current, value: event.target.value }
        editRef.current = next
        setEditing(next)
      }}
      onKeyDown={(event) => {
        event.stopPropagation()
        if (event.nativeEvent.isComposing) return
        if (event.key === 'Enter') {
          event.preventDefault()
          finishEdit(true, [event.shiftKey ? -1 : 1, 0], true)
        } else if (event.key === 'Tab') {
          event.preventDefault()
          finishEdit(true, [0, event.shiftKey ? -1 : 1], true)
        } else if (event.key === 'Escape') {
          event.preventDefault()
          finishEdit(false, null, true)
        }
      }}
      onBlur={() => finishEdit(true, null, false)}
    />
  ) : null

  const contextItems =
    contextAt.zone === 'head'
      ? columnMenu(contextAt.c)
      : contextAt.zone === 'row'
        ? rowMenu()
        : cellMenu()

  return (
    <div
      ref={rootRef}
      data-csv-grid=""
      className="csv-grid relative flex min-h-0 min-w-0 flex-1 flex-col outline-none"
      style={{ maxHeight: 'inherit' }}
      tabIndex={0}
      onKeyDown={onGridKey}
    >
      {find.open ? (
        <GridFindBar
          state={find}
          readOnly={readOnly}
          count={matches.length}
          current={currentMatch}
          onState={(next) => setFind((current) => ({ ...current, ...next }))}
          onStep={stepFind}
          onReplace={replaceOne}
          onReplaceAll={replaceAll}
          onClose={closeFind}
        />
      ) : null}
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <div
            ref={scrollRef}
            data-csv-scroll=""
            className="csv-scroll min-h-0 min-w-0 flex-1 overflow-auto select-none"
            style={{ maxHeight: 'inherit' }}
            onScroll={onScroll}
            onMouseDown={onPointerDown}
            onDoubleClick={onDoubleClick}
            onContextMenu={onContextMenu}
          >
            <div className="relative" style={{ width: totalWidth, height: totalHeight }}>
              <div
                className="csv-head sticky top-0 z-20"
                style={{ width: totalWidth, height: headHeight }}
              >
                <div
                  className="csv-corner"
                  style={{ width: gutter, height: headHeight }}
                  title="Select all"
                />
                {headCells}
                {editing?.r === 0 ? editor : null}
              </div>
              {bodyRowsDrawn}
              {editing && editing.r > 0 ? editor : null}
              {shown <= 1 ? (
                <p
                  className="absolute px-3 py-2 text-[12px] text-muted-foreground"
                  style={{ top: headHeight, left: gutter }}
                >
                  {filtered ? 'No rows match the filter.' : 'No rows yet.'}
                </p>
              ) : null}
            </div>
          </div>
        </ContextMenuTrigger>
        <ContextMenuContent
          className="w-56"
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            focusGrid()
          }}
        >
          <GridMenuItems items={contextItems} kind="context" onAction={runMenu} />
        </ContextMenuContent>
      </ContextMenu>
      {page ? (
        <GridStatus
          rows={rows}
          view={view}
          sel={bounds}
          colCount={colCount}
          filters={parsedFilters}
          fill={fill}
          readOnly={readOnly}
          onClearFilters={() => {
            setFilters([])
            focusGrid()
          }}
        />
      ) : fill ? (
        <p className="px-3 py-1 text-[11px] text-muted-foreground">
          Fill to {columnLabel(fill.c)}
          {fill.r}
        </p>
      ) : null}
      {page ? (
        <SplitDialog
          key={splitAt ?? -1}
          column={splitAt === null ? null : rows[0]?.[splitAt]?.trim() || columnLabel(splitAt)}
          onClose={() => setSplitAt(null)}
          onSplit={(delimiter) => {
            const c = splitAt
            setSplitAt(null)
            if (c !== null) splitColumn(c, delimiter)
          }}
        />
      ) : null}
    </div>
  )
}

function GridStatus({
  rows,
  view,
  sel,
  colCount,
  filters,
  fill,
  readOnly,
  onClearFilters
}: {
  rows: Grid
  view: GridView
  sel: Sel
  colCount: number
  filters: Array<ColumnFilter | null>
  fill: { r: number; c: number } | null
  readOnly: boolean
  onClearFilters: () => void
}): React.JSX.Element {
  const picked = useMemo(
    () => gridRows(view, Math.max(1, sel.r0), sel.r1).filter((r) => r > 0),
    [sel.r0, sel.r1, view]
  )
  const stats = useMemo(
    () => selectionStats(rows, picked, sel.c0, sel.c1),
    [picked, rows, sel.c0, sel.c1]
  )
  const single = sel.r0 === sel.r1 && sel.c0 === sel.c1
  const header = rows[0] ?? []
  const total = rows.length - 1
  const active = filters
    .map((filter, c) => (filter ? describeFilter(header[c]?.trim() || columnLabel(c), filter) : ''))
    .filter(Boolean)

  let left: React.ReactNode
  if (fill) left = `Fill to row ${fill.r}`
  else if (single) {
    const name = header[sel.c0]?.trim() || columnLabel(sel.c0)
    left = sel.r0 === 0 ? `Header · ${name}` : `${name} · row ${gridRow(view, sel.r0)}`
  } else {
    left = (
      <>
        <span>Count {stats.filled.toLocaleString()}</span>
        {stats.numbers > 0 ? (
          <>
            <span>Sum {formatStat(stats.sum)}</span>
            <span>Avg {formatStat(stats.mean)}</span>
            <span>Min {formatStat(stats.min)}</span>
            <span>Max {formatStat(stats.max)}</span>
          </>
        ) : null}
      </>
    )
  }

  return (
    <StatusLine className="justify-between">
      <div className="flex min-w-0 items-center gap-3 truncate" aria-live="polite">
        {left}
      </div>
      <div className="flex shrink-0 items-center gap-3">
        {active.length > 0 ? (
          <button
            type="button"
            className="truncate rounded-sm px-1 text-[var(--page-accent)] hover:bg-accent"
            title={`${active.join(', ')} · click to clear`}
            onClick={onClearFilters}
          >
            Showing {Math.max(0, (view?.length ?? 1) - 1).toLocaleString()} of{' '}
            {plural(total, 'row')}
          </button>
        ) : (
          <span>
            {plural(total, 'row')} · {plural(colCount, 'column')}
          </span>
        )}
        {readOnly ? (
          <span className="flex items-center gap-1">
            <Lock className="size-3" />
            Locked
          </span>
        ) : null}
      </div>
    </StatusLine>
  )
}
