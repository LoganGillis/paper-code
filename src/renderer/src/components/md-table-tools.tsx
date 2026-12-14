import type { Editor } from '@tiptap/core'
import { moveTableColumn, moveTableRow, selectedRect } from '@tiptap/pm/tables'
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BetweenHorizontalEnd,
  BetweenHorizontalStart,
  BetweenVerticalEnd,
  BetweenVerticalStart,
  PanelLeft,
  PanelTop,
  Trash2,
  X
} from 'lucide-react'
import type { TableTarget } from '@/lib/table-target'
import { cn } from '@/lib/utils'

type Action = {
  label: string
  icon: typeof ArrowUp
  run: (editor: Editor) => boolean
  danger?: boolean
}

function moveRow(editor: Editor, delta: number): boolean {
  const { state } = editor
  let rect
  try {
    rect = selectedRect(state)
  } catch {
    return false
  }
  const to = rect.top + delta
  if (to < 0 || to >= rect.map.height) return false
  return moveTableRow({ from: rect.top, to, select: true })(state, editor.view.dispatch)
}

function moveColumn(editor: Editor, delta: number): boolean {
  const { state } = editor
  let rect
  try {
    rect = selectedRect(state)
  } catch {
    return false
  }
  const to = rect.left + delta
  if (to < 0 || to >= rect.map.width) return false
  return moveTableColumn({ from: rect.left, to, select: true })(state, editor.view.dispatch)
}

const ROW: Action[] = [
  {
    label: 'Insert row above',
    icon: BetweenHorizontalStart,
    run: (editor) => editor.chain().focus().addRowBefore().run()
  },
  {
    label: 'Insert row below',
    icon: BetweenHorizontalEnd,
    run: (editor) => editor.chain().focus().addRowAfter().run()
  },
  { label: 'Move row up', icon: ArrowUp, run: (editor) => moveRow(editor, -1) },
  { label: 'Move row down', icon: ArrowDown, run: (editor) => moveRow(editor, 1) },
  {
    label: 'Delete row',
    icon: X,
    danger: true,
    run: (editor) => editor.chain().focus().deleteRow().run()
  }
]

const COLUMN: Action[] = [
  {
    label: 'Insert column left',
    icon: BetweenVerticalStart,
    run: (editor) => editor.chain().focus().addColumnBefore().run()
  },
  {
    label: 'Insert column right',
    icon: BetweenVerticalEnd,
    run: (editor) => editor.chain().focus().addColumnAfter().run()
  },
  { label: 'Move column left', icon: ArrowLeft, run: (editor) => moveColumn(editor, -1) },
  { label: 'Move column right', icon: ArrowRight, run: (editor) => moveColumn(editor, 1) },
  {
    label: 'Delete column',
    icon: X,
    danger: true,
    run: (editor) => editor.chain().focus().deleteColumn().run()
  }
]

const TABLE: Action[] = [
  {
    label: 'Header row',
    icon: PanelTop,
    run: (editor) => editor.chain().focus().toggleHeaderRow().run()
  },
  {
    label: 'Header column',
    icon: PanelLeft,
    run: (editor) => editor.chain().focus().toggleHeaderColumn().run()
  },
  {
    label: 'Delete table',
    icon: Trash2,
    danger: true,
    run: (editor) => editor.chain().focus().deleteTable().run()
  }
]

export function TableTools({
  editor,
  target
}: {
  editor: Editor
  target: TableTarget
}): React.JSX.Element {
  const group = (name: string, actions: Action[]): React.JSX.Element => (
    <div role="group" aria-label={name} className="flex items-center gap-0.5">
      <span className="px-1 text-[10.5px] font-medium tracking-wide text-muted-foreground uppercase">
        {name}
      </span>
      {actions.map((action) => (
        <button
          key={action.label}
          type="button"
          aria-label={action.label}
          title={action.label}
          className={cn(
            'inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground',
            action.danger && 'hover:text-destructive'
          )}
          onClick={() => {
            action.run(editor)
            editor.commands.focus()
          }}
        >
          <action.icon className="size-3.5" />
        </button>
      ))}
    </div>
  )
  return (
    <div
      role="toolbar"
      aria-label="Table"
      className="paper-float absolute z-20 flex items-center gap-1.5 rounded-lg px-1 py-0.5"
      style={{ top: target.top, left: target.left }}
      onMouseDown={(event) => event.preventDefault()}
    >
      {group('Row', ROW)}
      <span className="h-4 w-px bg-border" />
      {group('Column', COLUMN)}
      <span className="h-4 w-px bg-border" />
      {group('Table', TABLE)}
    </div>
  )
}
