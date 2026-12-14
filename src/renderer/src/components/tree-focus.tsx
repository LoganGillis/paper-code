import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { lockHint } from '@shared/locks'
import { useConfirm } from '@/lib/confirm'
import { isMac } from '@/lib/platform'
import { readIdList } from '@/lib/stored'
import { findAnyPage, findFolderNode } from '@/lib/pages'
import { treeKey, type TreeCommand } from '@/lib/tree-keys'
import {
  fallbackRow,
  navigate,
  pastePlace,
  reorderPlace,
  rowKey,
  typeahead,
  visibleRows,
  type TreeClip,
  type TreeRow,
  type TreeView
} from '@/lib/tree-nav'
import { useWorkspace } from '@/lib/workspace'
import { TreeFocusContext, type TreeFocusValue } from '@/lib/tree-focus'

const COLLAPSED_KEY = 'paper.collapsedFolders'
const HINT_ID = 'paper-tree-hint'
const TYPEAHEAD_MS = 700

function readCollapsed(): Set<string> {
  return new Set(readIdList(window.localStorage.getItem(COLLAPSED_KEY)))
}

function rowElement(container: HTMLElement | null, key: string): HTMLElement | null {
  if (!container) return null
  for (const element of container.querySelectorAll<HTMLElement>('[data-tree-key]')) {
    if (element.dataset.treeKey === key) return element
  }
  return null
}

function isTextField(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return Boolean(
    target.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]') ||
    target.closest('.cm-editor')
  )
}

function hint(message: string): void {
  if (message) toast(message, { id: HINT_ID })
}

/**
 * The sidebar tree's keyboard model: one tab stop that moves with the arrow keys, type-ahead,
 * and commands for the focused row. Keys act only while focus is on a row, or for undo and
 * redo in a menu opened from one; text fields keep their own keys.
 */
export function TreeFocusProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const ws = useWorkspace()
  const confirm = useConfirm()
  const view: TreeView = ws.showTrash ? 'trash' : ws.showArchived ? 'archive' : 'tree'
  const [collapsed, setCollapsed] = useState<Set<string>>(readCollapsed)
  const [focusKey, setFocusKey] = useState<string | null>(null)
  const [clip, setClip] = useState<TreeClip | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const renamingRef = useRef<string | null>(null)
  useLayoutEffect(() => {
    renamingRef.current = renaming
  }, [renaming])
  const container = useRef<HTMLDivElement>(null)
  const owns = useRef(false)
  const typed = useRef({ text: '', at: 0 })

  const rows = useMemo(
    () =>
      visibleRows({
        spaces: ws.spaces,
        trees: ws.trees,
        openSpaceIds: ws.openSpaceIds,
        collapsed,
        view
      }),
    [collapsed, view, ws.openSpaceIds, ws.spaces, ws.trees]
  )
  const rowsRef = useRef(rows)
  const previous = useRef(rows)
  const focusRef = useRef<string | null>(null)
  /** The row an undo or redo brought back, focused once the tree shows it. */
  const awaited = useRef<string | null>(null)

  /** A row to focus as soon as it is rendered, e.g. a pasted copy. */
  const pending = useRef<string | null>(null)

  const focusPending = useCallback((): void => {
    const key = pending.current
    const element = key ? rowElement(container.current, key) : null
    if (!element) return
    pending.current = null
    // A rename field in that row already has focus.
    if (element.contains(document.activeElement)) return
    element.focus()
    element.scrollIntoView({ block: 'nearest' })
  }, [])

  const focusRow = useCallback(
    (key: string, move = false) => {
      focusRef.current = key
      setFocusKey(key)
      if (!move) return
      owns.current = true
      pending.current = key
      focusPending()
      window.setTimeout(() => {
        if (pending.current === key) pending.current = null
      }, 2000)
    },
    [focusPending]
  )

  useLayoutEffect(() => {
    if (pending.current) focusPending()
  })

  // Keeps focus on the tree when its row is rebuilt or removed under it.
  useLayoutEffect(() => {
    const before = previous.current
    previous.current = rows
    rowsRef.current = rows
    const wanted = awaited.current
    awaited.current = null
    if (wanted && rows.some((row) => row.key === wanted)) {
      focusRow(wanted, true)
      return
    }
    const key = focusRef.current
    if (!key) return
    const present = rows.some((row) => row.key === key)
    // A row asked for before it shows, e.g. one an undo brings back, is waited for.
    if (!present && !before.some((row) => row.key === key)) return
    const next = present ? key : fallbackRow(before, rows, key)
    if (!next) return
    if (next !== key) {
      focusRef.current = next
      setFocusKey(next)
    }
    if (!owns.current) return
    const active = document.activeElement
    if (active && active !== document.body && active.isConnected) return
    rowElement(container.current, next)?.focus()
  }, [focusRow, rows])

  const setFolderOpen = useCallback((id: string, open: boolean) => {
    setCollapsed((current) => {
      if (current.has(id) === !open) return current
      const next = new Set(current)
      if (open) next.delete(id)
      else next.add(id)
      window.localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...next]))
      return next
    })
  }, [])

  const setOpen = useCallback(
    (row: TreeRow, open: boolean) => {
      if (row.kind === 'folder') setFolderOpen(row.id, open)
      if (row.kind === 'space' && ws.openSpaceIds.includes(row.id) !== open) ws.toggleSpace(row.id)
    },
    [setFolderOpen, ws]
  )

  const openRow = useCallback(
    (row: TreeRow, how: 'here' | 'newTab' | 'beside') => {
      if (row.kind !== 'page') {
        if (how === 'here') setOpen(row, !row.expanded)
        if (row.kind === 'folder') ws.selectFolder(row.spaceId, row.id)
        return
      }
      if (how === 'beside') {
        void ws.openBeside(row.id, row.spaceId)
        return
      }
      ws.selectFolder(row.spaceId, row.folderId)
      void ws.selectPage(row.id, row.spaceId, { newTab: how === 'newTab' })
    },
    [setOpen, ws]
  )

  const trashRow = useCallback(
    async (row: TreeRow) => {
      if (row.kind === 'space') return
      if (row.locked) {
        hint(lockHint(view === 'trash' ? 'purge' : 'delete'))
        return
      }
      if (row.kind === 'folder') {
        await ws.deleteFolder(row.id)
        return
      }
      if (view !== 'trash') {
        await ws.deletePage(row.id)
        return
      }
      const ok = await confirm({
        title: 'Delete this page forever?',
        description: `${row.label} will be removed for good. This cannot be undone.`,
        confirmLabel: 'Delete forever'
      })
      if (ok) await ws.purgePage(row.id)
      focusRow(row.key, true)
    },
    [confirm, focusRow, view, ws]
  )

  const paste = useCallback(
    async (row: TreeRow) => {
      if (!clip) return
      if (view !== 'tree') {
        hint('Paste into the page list, not the archive or trash.')
        return
      }
      const place = pastePlace(ws.trees[row.spaceId], clip, row)
      if ('reason' in place) {
        hint(place.reason)
        if (clip.mode === 'cut' && !place.reason) setClip(null)
        return
      }
      if (place.parent) setFolderOpen(place.parent, true)
      if (clip.mode === 'copy') {
        const copy =
          clip.kind === 'page'
            ? await ws.duplicatePage(clip.id, place)
            : await ws.duplicateFolder(clip.id, place)
        if (copy) focusRow(rowKey(clip.kind, copy), true)
        return
      }
      const moved =
        clip.kind === 'page'
          ? await ws.movePage({ id: clip.id, folderId: place.parent, beforeId: place.beforeId })
          : await ws.moveFolder({ id: clip.id, parentId: place.parent, beforeId: place.beforeId })
      if (!moved) return
      setClip(null)
      focusRow(rowKey(clip.kind, clip.id), true)
    },
    [clip, focusRow, setFolderOpen, view, ws]
  )

  const reorder = useCallback(
    async (row: TreeRow, direction: -1 | 1) => {
      if (row.kind === 'space' || view !== 'tree') return
      if (row.locked) {
        hint(lockHint('move'))
        return
      }
      const tree = ws.trees[row.spaceId]
      const place = tree ? reorderPlace(tree, row.kind, row.id, direction) : null
      if (!place) return
      const moved =
        row.kind === 'page'
          ? await ws.movePage({ id: row.id, folderId: place.parent, beforeId: place.beforeId })
          : await ws.moveFolder({ id: row.id, parentId: place.parent, beforeId: place.beforeId })
      if (moved) focusRow(row.key, true)
    },
    [focusRow, view, ws]
  )

  const step = useCallback(
    async (direction: 'undo' | 'redo') => {
      const result = await (direction === 'undo' ? ws.undoTree() : ws.redoTree())
      const row = result.status === 'done' ? result.action.row : undefined
      if (!row) return
      if (rowsRef.current.some((item) => item.key === row)) focusRow(row, true)
      // Else the next render decides: a step that removed the row leaves focus where it is.
      else awaited.current = row
    },
    [focusRow, ws]
  )

  const run = useCallback(
    (command: TreeCommand, row: TreeRow, element: HTMLElement): boolean => {
      switch (command) {
        case 'up':
        case 'down':
        case 'home':
        case 'end':
        case 'left':
        case 'right': {
          const result = navigate(rowsRef.current, row.key, command)
          if (result && 'focus' in result) focusRow(result.focus, true)
          if (result && 'expand' in result) setOpen(result.expand, true)
          if (result && 'collapse' in result) setOpen(result.collapse, false)
          return true
        }
        case 'open':
          openRow(row, 'here')
          return true
        case 'openNewTab':
          openRow(row, 'newTab')
          return true
        case 'openBeside':
          openRow(row, 'beside')
          return true
        case 'rename':
          if (view === 'trash') return true
          if (row.kind === 'page' && row.locked) hint(lockHint('change'))
          else setRenaming(row.key)
          return true
        case 'trash':
          void trashRow(row)
          return true
        case 'duplicate':
          if (row.kind === 'page' && view !== 'trash') {
            // Stays in the tree: the copy is focused, not opened.
            void ws.duplicatePage(row.id, undefined, false).then((copy) => {
              if (copy) focusRow(rowKey('page', copy), true)
            })
          }
          if (row.kind === 'folder') {
            void ws.duplicateFolder(row.id).then((copy) => {
              if (copy) focusRow(rowKey('folder', copy), true)
            })
          }
          return true
        case 'copy':
        case 'cut':
          if (row.kind === 'space' || view !== 'tree') return true
          if (command === 'cut' && row.locked) {
            hint(lockHint('move'))
            return true
          }
          setClip({ mode: command, kind: row.kind, id: row.id, spaceId: row.spaceId })
          if (command === 'copy') hint(`Copied “${row.label}”`)
          return true
        case 'paste':
          void paste(row)
          return true
        case 'moveUp':
        case 'moveDown':
          void reorder(row, command === 'moveUp' ? -1 : 1)
          return true
        case 'menu': {
          const rect = element.getBoundingClientRect()
          element.dispatchEvent(
            new MouseEvent('contextmenu', {
              bubbles: true,
              cancelable: true,
              clientX: rect.left + Math.min(rect.width / 2, 120),
              clientY: rect.bottom - 4
            })
          )
          return true
        }
        case 'escape':
          if (!clip) return false
          setClip(null)
          return true
        case 'undo':
        case 'redo':
          void step(command)
          return true
      }
    },
    [clip, focusRow, openRow, paste, reorder, setOpen, step, trashRow, view, ws]
  )

  const onKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.defaultPrevented || event.nativeEvent.isComposing) return
      const target = event.target as HTMLElement
      if (isTextField(target)) return
      const key = treeKey(event, isMac())
      if (!key) return
      const element = target.closest<HTMLElement>('[data-tree-key]')
      const inTree = element != null && container.current?.contains(element) === true
      // React passes keys up from portals too, so a menu opened on a row lands here.
      const inMenu = target.closest('[role="menu"]') != null
      if ('command' in key && (key.command === 'undo' || key.command === 'redo')) {
        if (!inTree && !inMenu) return
        event.preventDefault()
        void step(key.command)
        return
      }
      if (!inTree || !element) return
      const row = rowsRef.current.find((item) => item.key === element.dataset.treeKey)
      if (!row) return
      if ('char' in key) {
        const now = Date.now()
        const text = (now - typed.current.at < TYPEAHEAD_MS ? typed.current.text : '') + key.char
        if (text.trim() === '') return
        typed.current = { text, at: now }
        const match = typeahead(rowsRef.current, row.key, text)
        if (match) focusRow(match, true)
        event.preventDefault()
        return
      }
      if (run(key.command, row, element)) {
        event.preventDefault()
        event.stopPropagation()
      }
    },
    [focusRow, run, step]
  )

  // Clicking anywhere else hands focus away for good, even onto something that cannot take it.
  useEffect(() => {
    const onPointer = (event: PointerEvent): void => {
      const target = event.target instanceof Element ? event.target : null
      if (target && (container.current?.contains(target) || target.closest('[role="menu"]'))) {
        return
      }
      owns.current = false
    }
    document.addEventListener('pointerdown', onPointer, true)
    return () => document.removeEventListener('pointerdown', onPointer, true)
  }, [])

  // Edit → Undo and Redo in the app menu ask here first (src/main/edit-menu.ts).
  useEffect(() => {
    const hook = (command: unknown): boolean => {
      if (command !== 'undo' && command !== 'redo') return false
      const active = document.activeElement
      if (!active || isTextField(active)) return false
      const inTree = container.current?.contains(active) === true
      const inMenu = active.closest('[role="menu"]') != null && owns.current
      if (!inTree && !inMenu) return false
      void step(command)
      return true
    }
    const target = window as unknown as { paperTreeEdit?: (command: unknown) => boolean }
    target.paperTreeEdit = hook
    return () => {
      if (target.paperTreeEdit === hook) delete target.paperTreeEdit
    }
  }, [step])

  // A cut that can no longer be pasted (deleted, moved to another view) is dropped.
  useEffect(() => {
    if (!clip) return
    const tree = ws.trees[clip.spaceId]
    const still =
      clip.kind === 'page'
        ? findAnyPage(ws.trees, clip.id)?.page.deletedAt === null
        : findFolderNode(ws.trees, clip.id) != null
    if (!tree || !still) setClip(null)
  }, [clip, ws.trees])

  const tabStop = focusKey && rows.some((row) => row.key === focusKey) ? focusKey : rows[0]?.key
  const value = useMemo<TreeFocusValue>(
    () => ({
      focusKey: tabStop ?? null,
      collapsed,
      setFolderOpen,
      clip,
      renaming,
      setRenaming,
      menuCloseFocus: (event: Event) => {
        if (pending.current || renamingRef.current) event.preventDefault()
      },
      renameNew: (key: string) => {
        focusRow(key, true)
        setRenaming(key)
      },
      focusRow
    }),
    [clip, collapsed, tabStop, focusRow, renaming, setFolderOpen]
  )

  return (
    <TreeFocusContext.Provider value={value}>
      <div
        ref={container}
        role="tree"
        aria-label="Pages"
        className="paper-tree flex flex-col gap-2 py-1.5"
        onKeyDown={onKeyDown}
        onFocus={(event) => {
          owns.current = true
          const element = (event.target as HTMLElement).closest<HTMLElement>('[data-tree-key]')
          const key = element?.dataset.treeKey
          if (key && key !== focusRef.current) {
            focusRef.current = key
            setFocusKey(key)
          }
        }}
        onBlur={(event) => {
          const left = event.target
          // A row rebuilt under focus is disconnected; anything else means focus went elsewhere.
          window.setTimeout(() => {
            if (!left.isConnected) return
            const active = document.activeElement
            if (container.current?.contains(active)) return
            // A menu opened on a row still counts as the tree.
            if (active?.closest('[role="menu"]')) return
            owns.current = false
          })
        }}
      >
        {children}
      </div>
    </TreeFocusContext.Provider>
  )
}
