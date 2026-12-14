import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Editor } from '@tiptap/core'
import { Baseline, Check, ChevronDown, FileText, Link2 } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { PagePickList } from '@/components/page-picker'
import {
  BLOCK_KINDS,
  caretBlock,
  hasTextSelection,
  kindOf,
  turnInto,
  type BlockKind
} from '@/lib/block-actions'
import { HIGHLIGHT_COLORS, TEXT_COLORS } from '@/lib/markdown-doc'
import { filterPageHits } from '@/lib/pages'
import { modSymbol } from '@/lib/platform'
import { cn } from '@/lib/utils'
import { useWorkspace } from '@/lib/workspace'

type Place = { top: number; left: number; below: boolean }

const MARKS = [
  {
    mark: 'bold',
    label: 'Bold',
    keys: 'B',
    className: 'font-serif text-[15px] font-bold',
    text: 'B'
  },
  {
    mark: 'italic',
    label: 'Italic',
    keys: 'I',
    className: 'font-serif text-[15px] italic',
    text: 'I'
  },
  {
    mark: 'underline',
    label: 'Underline',
    keys: 'U',
    className: 'font-serif text-[15px] underline decoration-[1.5px] underline-offset-2',
    text: 'U'
  },
  {
    mark: 'strike',
    label: 'Strikethrough',
    keys: '⇧S',
    className: 'font-serif text-[15px] line-through',
    text: 'S'
  },
  { mark: 'code', label: 'Code', keys: 'E', className: 'font-mono text-[12px]', text: '</>' }
] as const

/** The floating toolbar over selected text: marks, link, colour, turn into, link to page. */
export function SelectionBubble({
  editor,
  box,
  onLink
}: {
  editor: Editor
  box: React.RefObject<HTMLDivElement | null>
  onLink: () => void
}): React.JSX.Element | null {
  const [place, setPlace] = useState<Place | null>(null)
  const [, setTick] = useState(0)
  const [open, setOpen] = useState<null | 'turn' | 'color' | 'page'>(null)
  const pressing = useRef(false)
  const bubble = useRef<HTMLDivElement>(null)
  const openRef = useRef(open)
  useEffect(() => {
    openRef.current = open
  }, [open])

  useEffect(() => {
    const measure = (): void => {
      const outer = box.current
      if (editor.isDestroyed || !outer) return
      if (openRef.current) {
        setTick((tick) => tick + 1)
        return
      }
      if (pressing.current || !editor.isEditable || !editor.view.hasFocus()) {
        setPlace(null)
        return
      }
      if (!hasTextSelection(editor.state)) {
        setPlace(null)
        return
      }
      const { from, to } = editor.state.selection
      const start = editor.view.coordsAtPos(from)
      const end = editor.view.coordsAtPos(to, -1)
      const rect = outer.getBoundingClientRect()
      const left = start.top === end.top ? (start.left + end.right) / 2 : start.left + 120
      // Above the selection unless the scrolling pane would cut it off.
      const view = outer.closest('.overflow-auto')?.getBoundingClientRect() ?? rect
      const below = start.top - view.top < 52
      setPlace({
        top: below ? end.bottom - rect.top + 8 : start.top - rect.top - 8,
        left: left - rect.left,
        below
      })
      setTick((tick) => tick + 1)
    }
    const down = (): void => {
      pressing.current = true
      if (!openRef.current) setPlace(null)
    }
    const up = (): void => {
      if (!pressing.current) return
      pressing.current = false
      requestAnimationFrame(measure)
    }
    const blur = ({ event }: { event: FocusEvent }): void => {
      const next = event.relatedTarget
      if (next instanceof Node && bubble.current?.contains(next)) return
      if (!openRef.current) setPlace(null)
    }
    const dom = editor.view.dom
    dom.addEventListener('mousedown', down)
    window.addEventListener('mouseup', up)
    editor.on('selectionUpdate', measure)
    editor.on('update', measure)
    editor.on('focus', measure)
    editor.on('blur', blur)
    return () => {
      dom.removeEventListener('mousedown', down)
      window.removeEventListener('mouseup', up)
      editor.off('selectionUpdate', measure)
      editor.off('update', measure)
      editor.off('focus', measure)
      editor.off('blur', blur)
    }
  }, [box, editor])

  // Keeps the bubble inside the editor's width.
  useLayoutEffect(() => {
    const el = bubble.current
    const outer = box.current
    if (!el || !outer || !place) return
    const width = el.offsetWidth
    const max = outer.clientWidth - width - 4
    const left = Math.max(4, Math.min(place.left - width / 2, max))
    el.style.left = `${left}px`
    el.style.top = place.below ? `${place.top}px` : `${place.top - el.offsetHeight}px`
  })

  if (!place) return null
  const target = caretBlock(editor.state)
  const kind = target ? kindOf(editor.state, target) : null
  const mod = modSymbol()
  const keepFocus = (event: Event): void => {
    event.preventDefault()
    setOpen(null)
    editor.commands.focus()
  }

  return (
    <div
      ref={bubble}
      role="toolbar"
      aria-label="Format text"
      className="paper-float paper-bubble absolute z-30 flex items-center gap-0.5 rounded-lg p-1"
      onMouseDown={(event) => {
        if (!(event.target instanceof HTMLInputElement)) event.preventDefault()
      }}
    >
      <DropdownMenu
        modal={false}
        open={open === 'turn'}
        onOpenChange={(next) => setOpen(next ? 'turn' : null)}
      >
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="paper-bubble-button gap-1 px-2 text-[12.5px]"
            disabled={!kind}
            title="Turn into"
          >
            {BLOCK_KINDS.find((item) => item.kind === kind)?.label ?? 'Turn into'}
            <ChevronDown className="size-3 opacity-60" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-48" onCloseAutoFocus={keepFocus}>
          <DropdownMenuLabel className="text-[11px] font-medium text-muted-foreground">
            Turn into
          </DropdownMenuLabel>
          {BLOCK_KINDS.map((item) => (
            <DropdownMenuItem
              key={item.kind}
              onSelect={() => {
                const current = caretBlock(editor.state)
                const tr = current ? turnInto(editor.state, current, item.kind as BlockKind) : null
                if (tr) editor.view.dispatch(tr)
              }}
            >
              {item.label}
              {item.kind === kind ? <Check className="ml-auto" /> : null}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <span className="mx-0.5 h-4 w-px bg-border" />
      {MARKS.map((item) => (
        <button
          key={item.mark}
          type="button"
          aria-label={item.label}
          aria-pressed={editor.isActive(item.mark)}
          title={`${item.label} ${mod}${item.keys}`}
          className={cn('paper-bubble-button w-7', item.className)}
          onClick={() => editor.chain().focus().toggleMark(item.mark).run()}
        >
          {item.text}
        </button>
      ))}
      <button
        type="button"
        aria-label="Link"
        aria-pressed={editor.isActive('link')}
        title={`Link ${mod}K`}
        className="paper-bubble-button w-7"
        onClick={() => {
          setPlace(null)
          onLink()
        }}
      >
        <Link2 className="size-4" />
      </button>
      <DropdownMenu
        modal={false}
        open={open === 'color'}
        onOpenChange={(next) => setOpen(next ? 'color' : null)}
      >
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label="Color"
            title="Text colour and highlight"
            className="paper-bubble-button w-7"
          >
            <Baseline className="size-4" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-44" onCloseAutoFocus={keepFocus}>
          <DropdownMenuLabel className="text-[11px] font-medium text-muted-foreground">
            Text
          </DropdownMenuLabel>
          {TEXT_COLORS.map((item) => (
            <DropdownMenuItem
              key={`fg-${item.label}`}
              onSelect={() => {
                if (!item.value) editor.chain().focus().unsetMark('textColor').run()
                else editor.chain().focus().setMark('textColor', { color: item.value }).run()
              }}
            >
              <span
                className="paper-swatch flex items-center justify-center text-[11px] font-semibold"
                style={{ color: item.value || 'var(--foreground)' }}
              >
                A
              </span>
              {item.label === 'Ink' ? 'Default' : item.label}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuLabel className="text-[11px] font-medium text-muted-foreground">
            Highlight
          </DropdownMenuLabel>
          {HIGHLIGHT_COLORS.map((item) => (
            <DropdownMenuItem
              key={`bg-${item.label}`}
              onSelect={() => {
                if (!item.value) editor.chain().focus().unsetMark('highlightColor').run()
                else editor.chain().focus().setMark('highlightColor', { color: item.value }).run()
              }}
            >
              <span className="paper-swatch" style={{ background: item.value || 'transparent' }} />
              {item.label === 'None' ? 'Default' : item.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <DropdownMenu
        modal={false}
        open={open === 'page'}
        onOpenChange={(next) => setOpen(next ? 'page' : null)}
      >
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label="Link to page"
            title="Link to page"
            className="paper-bubble-button w-7"
          >
            <FileText className="size-4" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-80 p-0" onCloseAutoFocus={keepFocus}>
          <PagePicker
            initial={editor.state.doc.textBetween(
              editor.state.selection.from,
              editor.state.selection.to,
              ' '
            )}
            onPick={(pageId) => {
              setOpen(null)
              editor.chain().focus().insertContent({ type: 'pageLink', attrs: { pageId } }).run()
            }}
          />
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

function PagePicker({
  initial,
  onPick
}: {
  initial: string
  onPick: (pageId: string) => void
}): React.JSX.Element {
  const { trees } = useWorkspace()
  // The selected text is the first search, when some page matches it.
  const [query, setQuery] = useState(() => {
    const text = initial.trim().slice(0, 60)
    return text && filterPageHits(trees, text).length > 0 ? text : ''
  })
  const [index, setIndex] = useState(0)
  const hits = useMemo(() => filterPageHits(trees, query).slice(0, 30), [query, trees])
  return (
    <div onKeyDown={(event) => event.stopPropagation()}>
      <Input
        autoFocus
        value={query}
        placeholder="Link to a page"
        className="h-9 rounded-none border-0 border-b text-[13px] shadow-none focus-visible:ring-0"
        onChange={(event) => {
          setQuery(event.target.value)
          setIndex(0)
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            const delta = event.key === 'ArrowDown' ? 1 : -1
            setIndex((current) => (current + delta + hits.length) % Math.max(1, hits.length))
          }
          if (event.key === 'Enter' && hits[index]) {
            event.preventDefault()
            onPick(hits[index].page.id)
          }
        }}
      />
      <PagePickList items={hits} index={index} onPick={(item) => onPick(item.page.id)} />
    </div>
  )
}
