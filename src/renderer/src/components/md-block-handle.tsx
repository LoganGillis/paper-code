import { useEffect, useImperativeHandle, useRef, useState } from 'react'
import type { Editor } from '@tiptap/core'
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  GripVertical,
  Palette,
  Plus,
  Repeat2,
  Trash2
} from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import {
  BLOCK_KINDS,
  blockAt,
  blockColor,
  caretBlock,
  colorBlock,
  deleteBlock,
  duplicateBlock,
  kindOf,
  lineBelow,
  moveBlock,
  refreshTarget,
  startBlockDrag,
  turnInto,
  type BlockKind,
  type BlockTarget
} from '@/lib/block-actions'
import { HIGHLIGHT_COLORS, TEXT_COLORS } from '@/lib/markdown-doc'
import { modSymbol } from '@/lib/platform'

/** Room the handle takes left of a block. */
const HANDLE_WIDTH = 44

type Spot = { target: BlockTarget; top: number; left: number }

export type BlockHandleApi = {
  /** Opens the block menu for the block at the caret. */
  openMenu: () => void
}

function firstLine(editor: Editor, target: BlockTarget): { top: number; bottom: number } | null {
  if (target.node.isAtom) return null
  let at = -1
  target.node.descendants((node, offset) => {
    if (at >= 0) return false
    if (node.isTextblock) {
      at = target.pos + 1 + offset + 1
      return false
    }
    return true
  })
  if (target.node.isTextblock) at = target.pos + 1
  if (at < 0) return null
  try {
    const coords = editor.view.coordsAtPos(at)
    return { top: coords.top, bottom: coords.bottom }
  } catch {
    return null
  }
}

function spotFor(editor: Editor, box: HTMLElement, target: BlockTarget): Spot | null {
  const dom = editor.view.nodeDOM(target.pos)
  if (!(dom instanceof HTMLElement)) return null
  const rect = dom.getBoundingClientRect()
  const outer = box.getBoundingClientRect()
  const line = firstLine(editor, target)
  const center = line ? (line.top + line.bottom) / 2 : rect.top + 14
  const item = target.node.type.name === 'listItem' || target.node.type.name === 'taskItem'
  return {
    target,
    top: center - outer.top - 12,
    left: Math.max(0, rect.left - outer.left - HANDLE_WIDTH - (item ? 18 : 2))
  }
}

/**
 * The ⋮⋮ handle and + left of the block under the pointer: drag to move the block, click for its
 * menu, + for a new line below with the slash menu open.
 */
export function BlockHandle({
  editor,
  box,
  ref
}: {
  editor: Editor
  box: React.RefObject<HTMLDivElement | null>
  ref?: React.Ref<BlockHandleApi>
}): React.JSX.Element | null {
  const [spot, setSpot] = useState<Spot | null>(null)
  const [menu, setMenu] = useState(false)
  const [dragging, setDragging] = useState(false)
  const handleRef = useRef<HTMLDivElement>(null)
  const frame = useRef(0)
  const menuRef = useRef(false)
  useEffect(() => {
    menuRef.current = menu
  }, [menu])

  useEffect(() => {
    const outer = box.current
    if (!outer) return
    const onMove = (event: MouseEvent): void => {
      if (menuRef.current || !editor.isEditable) return
      if (handleRef.current?.contains(event.target as Node)) return
      const { clientX, clientY } = event
      cancelAnimationFrame(frame.current)
      frame.current = requestAnimationFrame(() => {
        if (editor.isDestroyed) return
        const view = editor.view
        const content = view.dom.getBoundingClientRect()
        if (clientY < content.top || clientY > content.bottom) {
          setSpot(null)
          return
        }
        const x = Math.min(Math.max(clientX, content.left + 2), content.right - 2)
        const hit = view.posAtCoords({ left: x, top: clientY })
        if (!hit) return
        const target = blockAt(view.state.doc, hit.inside >= 0 ? hit.inside : hit.pos)
        if (!target) return
        setSpot((current) =>
          current && current.target.pos === target.pos && current.target.node === target.node
            ? current
            : spotFor(editor, outer, target)
        )
      })
    }
    const onLeave = (event: MouseEvent): void => {
      if (menuRef.current) return
      if (event.relatedTarget instanceof Node && outer.contains(event.relatedTarget)) return
      setSpot(null)
    }
    outer.addEventListener('mousemove', onMove)
    outer.addEventListener('mouseleave', onLeave)
    return () => {
      cancelAnimationFrame(frame.current)
      outer.removeEventListener('mousemove', onMove)
      outer.removeEventListener('mouseleave', onLeave)
    }
  }, [box, editor])

  // Typing hides the handle until the pointer moves again, as edits shift the blocks under it.
  useEffect(() => {
    const onUpdate = (): void => {
      if (!menuRef.current) setSpot(null)
    }
    editor.on('update', onUpdate)
    return () => {
      editor.off('update', onUpdate)
    }
  }, [editor])

  useImperativeHandle(
    ref,
    () => ({
      openMenu: () => {
        const outer = box.current
        if (!outer || !editor.isEditable) return
        const target = caretBlock(editor.state)
        const next = target ? spotFor(editor, outer, target) : null
        if (!next) return
        setSpot(next)
        setMenu(true)
      }
    }),
    [box, editor]
  )

  if (!spot || !editor.isEditable) return null
  const live = refreshTarget(editor.state.doc, spot.target)
  if (!live) return null

  const run = (make: (target: BlockTarget) => ReturnType<typeof moveBlock>): void => {
    const target = refreshTarget(editor.state.doc, spot.target)
    if (!target) return
    const tr = make(target)
    if (!tr) return
    editor.view.dispatch(tr)
    setSpot(null)
  }

  const addBelow = (): void => {
    const target = refreshTarget(editor.state.doc, spot.target)
    if (!target) return
    editor.view.focus()
    editor.view.dispatch(lineBelow(editor.state, target, '/'))
    setSpot(null)
  }

  const onDragStart = (event: React.DragEvent): void => {
    const target = refreshTarget(editor.state.doc, spot.target)
    if (target && startBlockDrag(editor.view, target, event.dataTransfer)) setDragging(true)
  }

  const kind = kindOf(editor.state, live)
  const textColor = blockColor(live.node, 'textColor')
  const highlight = blockColor(live.node, 'highlightColor')
  const $pos = editor.state.doc.resolve(live.pos)
  const index = $pos.index()
  const mod = modSymbol()

  return (
    <div
      ref={handleRef}
      className="paper-block-handle absolute z-20 flex items-center"
      data-dragging={dragging || undefined}
      style={{ top: spot.top, left: spot.left }}
      onMouseDown={(event) => {
        // Keep the caret in the text; the grip still drags.
        if (!(event.target as Element).closest('[draggable="true"]')) event.preventDefault()
      }}
    >
      <button
        type="button"
        tabIndex={-1}
        aria-label="Add a block below"
        title="Add a block below"
        className="paper-block-handle-button"
        onClick={addBelow}
      >
        <Plus className="size-4" />
      </button>
      <button
        type="button"
        tabIndex={-1}
        draggable
        aria-label="Drag to move, click for options"
        title="Drag to move · click for options"
        className="paper-block-handle-button cursor-grab active:cursor-grabbing"
        onDragStart={onDragStart}
        onDragEnd={() => {
          setDragging(false)
          setSpot(null)
        }}
        onClick={() => setMenu(true)}
      >
        <GripVertical className="size-4" />
      </button>
      <DropdownMenu open={menu} onOpenChange={setMenu} modal={false}>
        <DropdownMenuTrigger asChild>
          <span aria-hidden className="pointer-events-none absolute inset-0" />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          side="bottom"
          align="start"
          className="w-56"
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            editor.commands.focus()
          }}
        >
          <DropdownMenuLabel className="text-[11px] font-medium text-muted-foreground">
            {BLOCK_KINDS.find((item) => item.kind === kind)?.label ?? blockLabel(live)}
          </DropdownMenuLabel>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger disabled={!kind}>
              <Repeat2 />
              Turn into
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="w-48">
              {BLOCK_KINDS.map((item) => (
                <DropdownMenuItem
                  key={item.kind}
                  onSelect={() =>
                    run((target) => turnInto(editor.state, target, item.kind as BlockKind))
                  }
                >
                  {item.label}
                  {item.kind === kind ? <Check className="ml-auto" /> : null}
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger disabled={live.node.isAtom}>
              <Palette />
              Color
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="w-44">
              <DropdownMenuLabel className="text-[11px] font-medium text-muted-foreground">
                Text
              </DropdownMenuLabel>
              {TEXT_COLORS.map((item) => (
                <DropdownMenuItem
                  key={`fg-${item.label}`}
                  onSelect={() =>
                    run((target) => colorBlock(editor.state, target, 'textColor', item.value))
                  }
                >
                  <span
                    className="paper-swatch flex items-center justify-center text-[11px] font-semibold"
                    style={{ color: item.value || 'var(--foreground)' }}
                  >
                    A
                  </span>
                  {item.label === 'Ink' ? 'Default' : item.label}
                  {item.value === textColor ? <Check className="ml-auto" /> : null}
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-[11px] font-medium text-muted-foreground">
                Background
              </DropdownMenuLabel>
              {HIGHLIGHT_COLORS.map((item) => (
                <DropdownMenuItem
                  key={`bg-${item.label}`}
                  onSelect={() =>
                    run((target) => colorBlock(editor.state, target, 'highlightColor', item.value))
                  }
                >
                  <span
                    className="paper-swatch"
                    style={{ background: item.value || 'transparent' }}
                  />
                  {item.label === 'None' ? 'Default' : item.label}
                  {item.value === highlight ? <Check className="ml-auto" /> : null}
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => run((target) => duplicateBlock(editor.state, target))}>
            <Copy />
            Duplicate
            <DropdownMenuShortcut>{mod}D</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={index === 0}
            onSelect={() => run((target) => moveBlock(editor.state, target, -1))}
          >
            <ArrowUp />
            Move up
            <DropdownMenuShortcut>{mod}⇧↑</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={index >= $pos.parent.childCount - 1}
            onSelect={() => run((target) => moveBlock(editor.state, target, 1))}
          >
            <ArrowDown />
            Move down
            <DropdownMenuShortcut>{mod}⇧↓</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="text-destructive focus:text-destructive"
            onSelect={() => run((target) => deleteBlock(editor.state, target))}
          >
            <Trash2 />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

const NAMES: Record<string, string> = {
  image: 'Image',
  table: 'Table',
  columns: 'Columns',
  horizontalRule: 'Divider',
  blockMath: 'Equation',
  tableOfContents: 'Contents',
  runnableCode: 'Script block',
  csvEmbed: 'Table embed',
  chartEmbed: 'Chart',
  scriptRun: 'Script run'
}

function blockLabel(target: BlockTarget): string {
  return NAMES[target.node.type.name] ?? 'Block'
}
