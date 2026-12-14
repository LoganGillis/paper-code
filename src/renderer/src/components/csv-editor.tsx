import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { parseClipboardGrid, serializeCsv } from '@shared/csv'
import { Button } from '@/components/ui/button'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import {
  clampSel,
  cloneGrid,
  columnLabel,
  ensureSize,
  gridFrom,
  normalize,
  sameCells,
  selectionText,
  setCell,
  stepSel,
  type Sel
} from '@/lib/csv-grid'
import { createEchoGuard } from '@/lib/echo-guard'
import { onCommitOpenEdits } from '@/lib/open-edits'
import { errorText, showError } from '@/lib/notify'
import { cn } from '@/lib/utils'
import { isMac, modSymbol } from '@/lib/platform'

type Edit = { r: number; c: number; value: string }

type GridHandlers = {
  cellDown: (event: React.MouseEvent, r: number, c: number) => void
  cellEnter: (r: number, c: number) => void
  cellDouble: (r: number, c: number) => void
  rowDown: (event: React.MouseEvent, r: number) => void
  editChange: (value: string) => void
  editKey: (event: React.KeyboardEvent<HTMLInputElement>) => void
  editBlur: () => void
  fillDown: (event: React.MouseEvent) => void
}

const ARROWS: Record<string, [number, number]> = {
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1]
}

type RowProps = {
  row: string[]
  r: number
  /** Selected columns in this row; -1 when the row is not selected. */
  from: number
  to: number
  /** Column with the fill handle; -1 for none. */
  handle: number
  edit: Edit | null
  handlers: GridHandlers
}

function sameRow(a: RowProps, b: RowProps): boolean {
  return (
    a.r === b.r &&
    a.from === b.from &&
    a.to === b.to &&
    a.handle === b.handle &&
    a.edit === b.edit &&
    a.handlers === b.handlers &&
    sameCells(a.row, b.row)
  )
}

// Rows re-render only when their cells or their part of the selection change.
const GridRow = memo(function GridRow({
  row,
  r,
  from,
  to,
  handle,
  edit,
  handlers
}: RowProps): React.JSX.Element {
  return (
    <tr>
      <th
        className="csv-gutter cursor-pointer border-b border-r border-border/50 px-2 py-1 text-[11px] font-medium text-muted-foreground hover:bg-accent/60"
        onMouseDown={(event) => handlers.rowDown(event, r)}
      >
        {r + 1}
      </th>
      {row.map((cell, c) => {
        const editing = edit?.c === c ? edit : null
        return (
          <td
            key={c}
            className={cn(
              'relative min-w-28 border-b border-r border-border/40 px-2 py-1 align-top transition-colors duration-100',
              c >= from && c <= to && 'csv-cell-selected',
              r === 0 && 'font-medium'
            )}
            onMouseDown={(event) => handlers.cellDown(event, r, c)}
            onMouseEnter={() => handlers.cellEnter(r, c)}
            onDoubleClick={() => handlers.cellDouble(r, c)}
          >
            <span className={cn('block min-h-5 whitespace-nowrap', editing && 'invisible')}>
              {cell}
            </span>
            {editing ? (
              <input
                autoFocus
                value={editing.value}
                className="absolute inset-0 min-w-0 bg-transparent px-2 py-1 outline-none select-text"
                onChange={(event) => handlers.editChange(event.target.value)}
                onKeyDown={handlers.editKey}
                onBlur={handlers.editBlur}
              />
            ) : null}
            {handle === c ? (
              <span
                data-handle="fill"
                className="csv-fill absolute -right-1 -bottom-1 size-2 cursor-crosshair rounded-sm"
                onMouseDown={handlers.fillDown}
              />
            ) : null}
          </td>
        )
      })}
    </tr>
  )
}, sameRow)

export function CsvEditor({
  content,
  onChange,
  active = false,
  readOnly = false
}: {
  content: string
  onChange: (value: string) => void
  /** Focus the grid whenever this turns true. Only the full CSV page passes it. */
  active?: boolean
  readOnly?: boolean
}): React.JSX.Element {
  const [rows, setRows] = useState<string[][]>(() => gridFrom(content))
  const [sel, setSel] = useState<Sel>({ r0: 0, c0: 0, r1: 0, c1: 0 })
  const [editing, setEditing] = useState<Edit | null>(null)
  const [fill, setFill] = useState<{ toR: number; toC: number } | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<Sel | null>(null)
  const editRef = useRef<Edit | null>(null)
  const revealRef = useRef(false)
  const history = useRef<{ past: string[][][]; future: string[][][] }>({ past: [], future: [] })
  const [echo] = useState(() => createEchoGuard(content))

  useEffect(() => {
    if (echo.isEcho(content)) return
    echo.reset(content)
    const next = gridFrom(content)
    history.current = { past: [], future: [] }
    editRef.current = null
    setEditing(null)
    setRows(next)
    setSel((current) => clampSel(current, next.length, next[0]?.length ?? 1))
  }, [content, echo])

  const colCount = rows[0]?.length ?? 1
  const bounds = normalize(sel)

  const focusGrid = (): void => rootRef.current?.focus({ preventScroll: true })

  const applyGrid = (next: string[][], record: boolean): void => {
    if (record) {
      history.current.past.push(rows)
      if (history.current.past.length > 80) history.current.past.shift()
      history.current.future = []
    }
    setRows(next)
    const serialized = serializeCsv(next)
    echo.sent(serialized)
    onChange(serialized)
  }

  const commit = (next: string[][]): void => applyGrid(next, true)

  const undo = (): void => {
    const prev = history.current.past.pop()
    if (!prev) return
    history.current.future.push(rows)
    applyGrid(prev, false)
    setSel((current) => clampSel(current, prev.length, prev[0]?.length ?? 1))
  }

  const redo = (): void => {
    const next = history.current.future.pop()
    if (!next) return
    history.current.past.push(rows)
    applyGrid(next, false)
    setSel((current) => clampSel(current, next.length, next[0]?.length ?? 1))
  }

  const startEdit = (r: number, c: number, value: string): void => {
    const next = { r, c, value }
    editRef.current = next
    setEditing(next)
  }

  const finishEdit = (save: boolean, step: [number, number] | null, refocus: boolean): void => {
    const current = editRef.current
    if (!current) return
    editRef.current = null
    setEditing(null)
    if (save && (rows[current.r]?.[current.c] ?? '') !== current.value) {
      commit(setCell(rows, current.r, current.c, current.value))
    }
    if (step) {
      const at = { r0: current.r, c0: current.c, r1: current.r, c1: current.c }
      setSel(stepSel(at, step[0], step[1], rows.length, colCount))
    }
    if (refocus) focusGrid()
  }

  const applyFill = (target: Sel): void => {
    const source = normalize(sel)
    const dest = normalize(target)
    const next = cloneGrid(rows)
    const patternH = source.c1 - source.c0 + 1
    const patternV = source.r1 - source.r0 + 1
    for (let r = dest.r0; r <= dest.r1; r += 1) {
      for (let c = dest.c0; c <= dest.c1; c += 1) {
        const sample =
          rows[source.r0 + ((r - dest.r0) % patternV)]?.[source.c0 + ((c - dest.c0) % patternH)] ??
          ''
        if (!next[r]) next[r] = []
        next[r][c] = sample
      }
    }
    commit(ensureSize(next, next.length, next[0]?.length ?? 1))
    setSel(dest)
  }

  const insertRow = (at: number): void => {
    const next = [...rows]
    next.splice(
      at,
      0,
      Array.from({ length: colCount }, () => '')
    )
    commit(next)
    setSel({ r0: at, c0: bounds.c0, r1: at, c1: bounds.c1 })
  }

  const insertColumn = (at: number): void => {
    commit(
      rows.map((row) => {
        const copy = [...row]
        copy.splice(at, 0, '')
        return copy
      })
    )
    setSel({ r0: bounds.r0, c0: at, r1: bounds.r1, c1: at })
  }

  const deleteRows = (): void => {
    if (rows.length <= 1) return
    const next = [...rows]
    next.splice(bounds.r0, bounds.r1 - bounds.r0 + 1)
    commit(next.length > 0 ? next : [['']])
    const r = Math.min(bounds.r0, Math.max(0, (next.length > 0 ? next.length : 1) - 1))
    setSel({ r0: r, c0: bounds.c0, r1: r, c1: bounds.c0 })
  }

  const deleteColumns = (): void => {
    if (colCount <= 1) return
    const next = rows.map((row) => row.filter((_, index) => index < bounds.c0 || index > bounds.c1))
    commit(next)
    const c = Math.min(bounds.c0, Math.max(0, (next[0]?.length ?? 1) - 1))
    setSel({ r0: bounds.r0, c0: c, r1: bounds.r0, c1: c })
  }

  const copySelection = (): void => {
    navigator.clipboard
      .writeText(selectionText(rows, bounds))
      .catch((cause) => showError(errorText(cause, 'Could not copy the cells')))
  }

  const pasteAtSelection = async (): Promise<void> => {
    let text: string
    try {
      text = await navigator.clipboard.readText()
    } catch (cause) {
      showError(errorText(cause, 'Could not read the clipboard'))
      return
    }
    const pasted = parseClipboardGrid(text)
    if (pasted.length === 0) return
    const next = cloneGrid(rows)
    pasted.forEach((line, rOffset) => {
      line.forEach((cell, cOffset) => {
        const r = bounds.r0 + rOffset
        const c = bounds.c0 + cOffset
        while (next.length <= r) next.push(Array.from({ length: next[0]?.length ?? 1 }, () => ''))
        next.forEach((row) => {
          while (row.length <= c) row.push('')
        })
        next[r][c] = cell
      })
    })
    commit(ensureSize(next, next.length, Math.max(...next.map((row) => row.length))))
  }

  const clearSelection = (): void => {
    const next = [...rows]
    for (let r = bounds.r0; r <= bounds.r1; r += 1) {
      if (!next[r]) continue
      next[r] = next[r].map((cell, c) => (c >= bounds.c0 && c <= bounds.c1 ? '' : cell))
    }
    commit(next)
  }

  const duplicateRows = (): void => {
    const copies = rows.slice(bounds.r0, bounds.r1 + 1).map((row) => [...row])
    const next = [...rows]
    next.splice(bounds.r1 + 1, 0, ...copies)
    commit(next)
    setSel({
      r0: bounds.r1 + 1,
      c0: bounds.c0,
      r1: bounds.r1 + copies.length,
      c1: bounds.c1
    })
  }

  const selectAll = (): void => {
    setSel({ r0: 0, c0: 0, r1: rows.length - 1, c1: colCount - 1 })
  }

  const moveTo = (next: Sel): void => {
    revealRef.current = true
    setSel(next)
  }

  // Keys only reach the grid while it has focus, so hidden tabs and embeds stay quiet.
  const onGridKey = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    if (event.target !== event.currentTarget || editRef.current) return
    const key = event.key
    const lower = key.toLowerCase()
    const mod = event.metaKey || event.ctrlKey
    if (mod && !event.altKey && lower === 'c') {
      // A real text selection (output text, say) copies as usual.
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
    const arrow = ARROWS[key]
    if (arrow && !mod && !event.altKey) {
      event.preventDefault()
      moveTo(stepSel(sel, arrow[0], arrow[1], rows.length, colCount, event.shiftKey))
      return
    }
    if (readOnly) return
    if (mod && !event.altKey) {
      if (lower === 'v') {
        event.preventDefault()
        void pasteAtSelection()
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
      clearSelection()
      return
    }
    if (key === 'Enter') {
      event.preventDefault()
      startEdit(bounds.r0, bounds.c0, rows[bounds.r0]?.[bounds.c0] ?? '')
      return
    }
    if (key === 'Tab') {
      event.preventDefault()
      moveTo(stepSel(sel, 0, event.shiftKey ? -1 : 1, rows.length, colCount))
      return
    }
    if (key.length === 1) {
      event.preventDefault()
      startEdit(bounds.r0, bounds.c0, key)
    }
  }

  const live: GridHandlers = {
    cellDown(event, r, c) {
      const target = event.target as HTMLElement
      if (target.dataset.handle || target.closest('input')) return
      if (event.button !== 0) return
      event.preventDefault()
      finishEdit(true, null, false)
      focusGrid()
      // A stale text selection elsewhere would otherwise win ⌘C.
      const selection = window.getSelection()
      if (selection && !selection.isCollapsed) selection.removeAllRanges()
      const next = event.shiftKey ? { ...sel, r1: r, c1: c } : { r0: r, c0: c, r1: r, c1: c }
      setSel(next)
      dragRef.current = next
    },
    cellEnter(r, c) {
      if (!dragRef.current) return
      setSel({ ...dragRef.current, r1: r, c1: c })
    },
    cellDouble(r, c) {
      if (!readOnly) startEdit(r, c, rows[r]?.[c] ?? '')
    },
    rowDown(event, r) {
      event.preventDefault()
      finishEdit(true, null, false)
      const lastC = colCount - 1
      setSel(
        event.shiftKey ? { ...sel, r1: r, c0: 0, c1: lastC } : { r0: r, c0: 0, r1: r, c1: lastC }
      )
      focusGrid()
    },
    editChange(value) {
      const current = editRef.current
      if (!current) return
      const next = { ...current, value }
      editRef.current = next
      setEditing(next)
    },
    editKey(event) {
      if (event.nativeEvent.isComposing) return
      if (event.key === 'Enter') {
        event.preventDefault()
        finishEdit(true, [1, 0], true)
      } else if (event.key === 'Tab') {
        event.preventDefault()
        finishEdit(true, [0, event.shiftKey ? -1 : 1], true)
      } else if (event.key === 'Escape') {
        event.preventDefault()
        finishEdit(false, null, true)
      }
    },
    editBlur() {
      finishEdit(true, null, false)
    },
    fillDown(event) {
      event.preventDefault()
      event.stopPropagation()
      let target: { toR: number; toC: number } | null = null
      const onMove = (move: MouseEvent): void => {
        const el = document.elementFromPoint(move.clientX, move.clientY)
        const td = el?.closest('td')
        const tr = td?.parentElement
        if (!td || !tr?.parentElement || !rootRef.current?.contains(td)) return
        const nextC = [...tr.children].indexOf(td) - 1
        const nextR = [...tr.parentElement.children].indexOf(tr)
        if (nextC < 0 || nextR < 0) return
        target = { toR: nextR, toC: nextC }
        setFill(target)
      }
      const onUp = (): void => {
        window.removeEventListener('mousemove', onMove)
        window.removeEventListener('mouseup', onUp)
        setFill(null)
        if (target) applyFill({ r0: sel.r0, c0: sel.c0, r1: target.toR, c1: target.toC })
      }
      window.addEventListener('mousemove', onMove)
      window.addEventListener('mouseup', onUp)
    }
  }

  const latest = useRef<GridHandlers>(null)
  useLayoutEffect(() => {
    latest.current = live
  })
  const handlers = useMemo<GridHandlers>(
    () => ({
      cellDown: (event: React.MouseEvent, r: number, c: number) =>
        latest.current?.cellDown(event, r, c),
      cellEnter: (r: number, c: number) => latest.current?.cellEnter(r, c),
      cellDouble: (r: number, c: number) => latest.current?.cellDouble(r, c),
      rowDown: (event: React.MouseEvent, r: number) => latest.current?.rowDown(event, r),
      editChange: (value: string) => latest.current?.editChange(value),
      editKey: (event: React.KeyboardEvent<HTMLInputElement>) => latest.current?.editKey(event),
      editBlur: () => latest.current?.editBlur(),
      fillDown: (event: React.MouseEvent) => latest.current?.fillDown(event)
    }),
    []
  )

  useLayoutEffect(() => {
    if (!revealRef.current) return
    revealRef.current = false
    const cell = rootRef.current?.querySelector('tbody')?.children[sel.r1]?.children[sel.c1 + 1]
    cell?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [sel])

  useEffect(() => {
    const onUp = (): void => {
      dragRef.current = null
    }
    window.addEventListener('mouseup', onUp)
    return () => window.removeEventListener('mouseup', onUp)
  }, [])

  useEffect(() => {
    if (active) rootRef.current?.focus({ preventScroll: true })
  }, [active])

  // ⌘S, closing the window and quitting save a cell that is still being typed.
  useEffect(
    () =>
      onCommitOpenEdits(() => {
        const root = rootRef.current
        const focused = Boolean(root?.contains(document.activeElement))
        latest.current?.editBlur()
        if (focused) root?.focus({ preventScroll: true })
      }),
    []
  )

  const shortcut = isMac() ? (key: string) => `⌘${key}` : (key: string) => `${modSymbol()}+${key}`

  return (
    <div
      ref={rootRef}
      data-csv-grid=""
      className="flex min-h-0 min-w-0 flex-1 flex-col outline-none"
      tabIndex={0}
      onKeyDown={onGridKey}
    >
      {readOnly ? null : (
        <div
          className="flex flex-wrap gap-1 border-b border-border/60 px-3 py-1.5"
          onMouseDown={(event) => event.preventDefault()}
        >
          <Button type="button" variant="ghost" size="sm" onClick={() => insertRow(bounds.r0)}>
            Insert row
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={deleteRows}>
            Delete row
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => insertColumn(bounds.c0)}>
            Insert column
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={deleteColumns}>
            Delete column
          </Button>
        </div>
      )}
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <div className="min-h-0 min-w-0 flex-1 overflow-auto select-none">
            <table className="w-max min-w-full border-collapse text-[13px] select-none">
              <thead className="csv-head sticky top-0 z-10">
                <tr>
                  <th
                    className="w-10 cursor-pointer border-b border-r border-border/50 px-2 py-1 text-[11px] font-medium text-muted-foreground"
                    onMouseDown={(event) => {
                      event.preventDefault()
                      finishEdit(true, null, false)
                      selectAll()
                      focusGrid()
                    }}
                  />
                  {rows[0]?.map((_, c) => (
                    <th
                      key={c}
                      className={cn(
                        'min-w-28 cursor-pointer border-b border-r border-border/50 px-2 py-1 text-left text-[11px] font-medium text-muted-foreground hover:bg-accent/60',
                        bounds.c0 === c &&
                          bounds.c1 === c &&
                          bounds.r0 === 0 &&
                          bounds.r1 === rows.length - 1 &&
                          'bg-accent/70'
                      )}
                      onMouseDown={(event) => {
                        event.preventDefault()
                        finishEdit(true, null, false)
                        const lastR = rows.length - 1
                        setSel(
                          event.shiftKey
                            ? { ...sel, c1: c, r0: 0, r1: lastR }
                            : { r0: 0, c0: c, r1: lastR, c1: c }
                        )
                        focusGrid()
                      }}
                    >
                      {columnLabel(c)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, r) => {
                  const inRange = r >= bounds.r0 && r <= bounds.r1
                  return (
                    <GridRow
                      key={r}
                      row={row}
                      r={r}
                      from={inRange ? bounds.c0 : -1}
                      to={inRange ? bounds.c1 : -1}
                      handle={!readOnly && r === bounds.r1 ? bounds.c1 : -1}
                      edit={editing?.r === r ? editing : null}
                      handlers={handlers}
                    />
                  )
                })}
              </tbody>
            </table>
          </div>
        </ContextMenuTrigger>
        <ContextMenuContent
          className="w-52"
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            focusGrid()
          }}
        >
          {readOnly ? null : (
            <>
              <ContextMenuItem onSelect={() => insertRow(bounds.r0)}>
                Insert row above
              </ContextMenuItem>
              <ContextMenuItem onSelect={() => insertRow(bounds.r1 + 1)}>
                Insert row below
              </ContextMenuItem>
              <ContextMenuItem onSelect={duplicateRows}>Duplicate row</ContextMenuItem>
              <ContextMenuItem onSelect={deleteRows}>Delete row</ContextMenuItem>
              <ContextMenuSeparator />
              <ContextMenuItem onSelect={() => insertColumn(bounds.c0)}>
                Insert column left
              </ContextMenuItem>
              <ContextMenuItem onSelect={() => insertColumn(bounds.c1 + 1)}>
                Insert column right
              </ContextMenuItem>
              <ContextMenuItem onSelect={deleteColumns}>Delete column</ContextMenuItem>
              <ContextMenuSeparator />
            </>
          )}
          <ContextMenuItem onSelect={copySelection}>
            Copy
            <ContextMenuShortcut>{shortcut('C')}</ContextMenuShortcut>
          </ContextMenuItem>
          {readOnly ? null : (
            <>
              <ContextMenuItem onSelect={() => void pasteAtSelection()}>
                Paste
                <ContextMenuShortcut>{shortcut('V')}</ContextMenuShortcut>
              </ContextMenuItem>
              <ContextMenuItem onSelect={clearSelection}>
                Clear
                <ContextMenuShortcut>⌫</ContextMenuShortcut>
              </ContextMenuItem>
            </>
          )}
          <ContextMenuSeparator />
          <ContextMenuItem onSelect={selectAll}>
            Select all
            <ContextMenuShortcut>{shortcut('A')}</ContextMenuShortcut>
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
      {fill ? (
        <p className="px-3 py-1 text-[11px] text-muted-foreground">
          Fill to {columnLabel(fill.toC)}
          {fill.toR + 1}
        </p>
      ) : null}
    </div>
  )
}
