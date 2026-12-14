import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Placeholder from '@tiptap/extension-placeholder'
import Typography from '@tiptap/extension-typography'
import type { Editor } from '@tiptap/react'
import { getSchema, type AnyExtension } from '@tiptap/core'
import type { Schema } from '@tiptap/pm/model'
import { NodeSelection, TextSelection } from '@tiptap/pm/state'
import type { EditorProps } from '@tiptap/pm/view'
import {
  CaseSensitive,
  ChartColumn,
  ChevronDown,
  ChevronUp,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Link2,
  X
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ChartEmbed } from '@/components/md-chart-embed'
import { CsvEmbed } from '@/components/md-csv-embed'
import { PageLink } from '@/components/md-page-link'
import { RunnableCode } from '@/components/md-run-block'
import { ScriptRun } from '@/components/md-script-run'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import { PagePickList } from '@/components/page-picker'
import { fixDuplicateBlockIds } from '@/lib/block-ids'
import { createEchoGuard } from '@/lib/echo-guard'
import {
  HIGHLIGHT_COLORS,
  TEXT_COLORS,
  cleanPastedSlice,
  loadDoc,
  withoutBlockIds
} from '@/lib/markdown-doc'
import { HighlightColor, TextColor, UnderlineMark } from '@/lib/markdown-marks'
import { errorText, showError } from '@/lib/notify'
import { filterPageHits } from '@/lib/pages'
import { setRunContext } from '@/lib/run-context'
import { wordAt } from '@/lib/spell-word'
import { cn } from '@/lib/utils'
import { useWorkspace } from '@/lib/workspace'
import { api } from '@/lib/rpc'

type SlashItem = {
  title: string
  hint?: string
  group: string
  aliases: string[]
  icon?: React.ReactNode
  run: (editor: Editor) => void
}

type Menu = {
  query: string
  from: number
  to: number
  index: number
  top: number
  left: number
  kind: 'slash' | 'wiki'
}

type SpellHit = { word: string; from: number; to: number; suggestions: string[] }

function editorExtensions(compact: boolean, placeholder: string): AnyExtension[] {
  const base = [
    StarterKit.configure({ heading: { levels: [1, 2, 3] } }),
    Typography,
    Placeholder.configure({ placeholder })
  ]
  if (compact) return base
  return [
    ...base,
    RunnableCode,
    CsvEmbed,
    ChartEmbed,
    PageLink,
    ScriptRun,
    TextColor,
    HighlightColor,
    UnderlineMark
  ]
}

const schemas = new Map<boolean, Schema>()

// Built once per variant so stored docs can be checked before an editor exists.
function schemaFor(compact: boolean): Schema {
  let schema = schemas.get(compact)
  if (!schema) {
    schema = getSchema(editorExtensions(compact, ''))
    schemas.set(compact, schema)
  }
  return schema
}

function insideGrid(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('[data-csv-grid]') !== null
}

const slashItems: SlashItem[] = [
  {
    title: 'Text',
    group: 'Text',
    aliases: ['text', 'p'],
    run: (editor) => editor.chain().focus().setParagraph().run()
  },
  {
    title: 'Heading 1',
    group: 'Text',
    aliases: ['h1', 'heading'],
    run: (editor) => editor.chain().focus().toggleHeading({ level: 1 }).run()
  },
  {
    title: 'Heading 2',
    group: 'Text',
    aliases: ['h2'],
    run: (editor) => editor.chain().focus().toggleHeading({ level: 2 }).run()
  },
  {
    title: 'Heading 3',
    group: 'Text',
    aliases: ['h3'],
    run: (editor) => editor.chain().focus().toggleHeading({ level: 3 }).run()
  },
  {
    title: 'Bullet list',
    group: 'Text',
    aliases: ['ul', 'list', 'bullet'],
    run: (editor) => editor.chain().focus().toggleBulletList().run()
  },
  {
    title: 'Numbered list',
    group: 'Text',
    aliases: ['ol', 'number'],
    run: (editor) => editor.chain().focus().toggleOrderedList().run()
  },
  {
    title: 'Quote',
    group: 'Text',
    aliases: ['quote', 'blockquote'],
    run: (editor) => editor.chain().focus().toggleBlockquote().run()
  },
  {
    title: 'Divider',
    group: 'Text',
    aliases: ['hr', 'div', 'divider'],
    run: (editor) => editor.chain().focus().setHorizontalRule().run()
  },
  {
    title: 'Runnable script',
    group: 'Paper',
    aliases: ['run', 'js', 'ts', 'inline'],
    icon: <FileCode2 className="size-3.5" />,
    run: (editor) =>
      editor
        .chain()
        .focus()
        .insertContent({ type: 'runnableCode', attrs: { language: 'javascript' } })
        .run()
  },
  {
    title: 'Run a page',
    group: 'Paper',
    aliases: ['play', 'remote', 'script'],
    icon: <FileCode2 className="size-3.5" />,
    run: (editor) => editor.chain().focus().insertContent({ type: 'scriptRun' }).run()
  },
  {
    title: 'Plain code',
    group: 'Paper',
    aliases: ['pre', 'fence', 'code'],
    run: (editor) => editor.chain().focus().toggleCodeBlock().run()
  },
  {
    title: 'CSV preview',
    group: 'Paper',
    aliases: ['csv', 'table', 'data'],
    icon: <FileSpreadsheet className="size-3.5" />,
    run: (editor) => editor.chain().focus().insertContent({ type: 'csvEmbed' }).run()
  },
  {
    title: 'Chart',
    group: 'Paper',
    aliases: ['chart', 'graph', 'plot', 'viz'],
    icon: <ChartColumn className="size-3.5" />,
    run: (editor) => editor.chain().focus().insertContent({ type: 'chartEmbed' }).run()
  },
  {
    title: 'Page link',
    group: 'Paper',
    aliases: ['link', 'page', 'ref'],
    icon: <Link2 className="size-3.5" />,
    run: (editor) => editor.chain().focus().insertContent({ type: 'pageLink' }).run()
  }
]

function slashQuery(editor: Editor): { query: string; from: number; to: number } | null {
  const { $from } = editor.state.selection
  if ($from.parent.type.name !== 'paragraph') return null
  const text = $from.parent.textBetween(0, $from.parentOffset, undefined, '\ufffc')
  const match = text.match(/(?:^|\s)\/([a-z0-9]*)$/i)
  if (!match) return null
  const to = $from.pos
  const from = to - match[0].trimStart().length
  return { query: match[1] ?? '', from, to }
}

function wikiQuery(editor: Editor): { query: string; from: number; to: number } | null {
  const { $from } = editor.state.selection
  if ($from.parent.type.name !== 'paragraph') return null
  const text = $from.parent.textBetween(0, $from.parentOffset, undefined, '\ufffc')
  const match = text.match(/\[\[([^\]]*)$/)
  if (!match) return null
  const to = $from.pos
  const from = to - match[0].length
  return { query: match[1] ?? '', from, to }
}

export function MarkdownEditor({
  content,
  onChange,
  placeholder = 'Write, or type / for commands',
  compact = false,
  restoreFocus = false,
  pageId,
  spaceId,
  readOnly = false,
  active = true,
  spellcheck = true
}: {
  content: string
  onChange: (value: string) => void
  placeholder?: string
  compact?: boolean
  restoreFocus?: boolean
  pageId?: string
  spaceId?: string
  readOnly?: boolean
  active?: boolean
  spellcheck?: boolean
}): React.JSX.Element {
  const { trees } = useWorkspace()
  const [initial] = useState(() => loadDoc(content, schemaFor(compact)))
  const [problem, setProblem] = useState<string | null>(initial.problem)
  const [echo] = useState(() => createEchoGuard(content))
  const editable = !readOnly && !problem
  const extensions = useMemo(() => editorExtensions(compact, placeholder), [compact, placeholder])
  const [spell, setSpell] = useState<SpellHit | null>(null)
  const [findOpen, setFindOpen] = useState(false)
  const [findQuery, setFindQuery] = useState('')
  const [findIndex, setFindIndex] = useState(0)
  const [matchCase, setMatchCase] = useState(false)
  const [menu, setMenu] = useState<Menu | null>(null)
  const activeRef = useRef(active)
  const menuKeysRef = useRef<(event: KeyboardEvent) => boolean>(() => false)

  // The slash and [[ menus follow the caret, and only while this editor has focus in the open pane.
  const refreshMenu = (instance: Editor): void => {
    if (!activeRef.current || !instance.isEditable || !instance.view.hasFocus()) {
      setMenu(null)
      return
    }
    const slash = slashQuery(instance)
    const wiki = compact ? null : wikiQuery(instance)
    const next = slash
      ? { ...slash, kind: 'slash' as const }
      : wiki
        ? { ...wiki, kind: 'wiki' as const }
        : null
    if (!next) {
      setMenu(null)
      return
    }
    const coords = instance.view.coordsAtPos(next.to)
    const parent = instance.view.dom.getBoundingClientRect()
    setMenu((current) => ({
      ...next,
      index:
        current?.kind === next.kind && current.from === next.from && current.query === next.query
          ? current.index
          : 0,
      top: coords.bottom - parent.top + 6,
      left: coords.left - parent.left
    }))
  }

  const editorProps = useMemo<EditorProps>(
    () => ({
      attributes: {
        class: compact ? 'tiptap tiptap-compact px-0.5' : 'tiptap min-h-[50vh] px-1'
      },
      handleKeyDown: (_view, event) => menuKeysRef.current(event),
      // An embedded CSV grid handles its own clicks; ProseMirror selecting the node steals focus.
      handleDOMEvents: { mousedown: (_view, event) => insideGrid(event.target) },
      transformPasted: (slice) => cleanPastedSlice(slice)
    }),
    [compact]
  )

  const editor = useEditor({
    extensions,
    content: initial.doc,
    editable,
    editorProps,
    onCreate: ({ editor: instance }) => {
      const fix = fixDuplicateBlockIds(instance.state)
      if (fix) instance.view.dispatch(fix.setMeta('addToHistory', false))
    },
    onTransaction: ({ editor: instance }) => refreshMenu(instance),
    onUpdate: ({ editor: instance, transaction, appendedTransactions }) => {
      // setEditable reports an update without a change.
      if (!transaction.docChanged && appendedTransactions.length === 0) return
      if (!editable || !instance.isEditable) return
      const json = JSON.stringify(instance.getJSON())
      echo.sent(json)
      onChange(json)
    }
  })

  useEffect(() => {
    activeRef.current = active
    if (!active) setMenu(null)
  }, [active])

  useEffect(() => {
    if (!editor) return
    setRunContext(editor, pageId ?? '', spaceId ?? '')
  }, [editor, pageId, spaceId])

  useEffect(() => {
    if (!editor) return
    if (editor.isEditable !== editable) editor.setEditable(editable)
    if (!editable) setMenu(null)
  }, [editor, editable])

  // Outside changes only: this editor's own saves come back as `content` and are skipped, so the
  // caret and anything typed since stay put. Outside changes are not undoable.
  useEffect(() => {
    if (!editor || echo.isEcho(content)) return
    if (JSON.stringify(editor.getJSON()) === content) return
    const next = loadDoc(content, schemaFor(compact))
    echo.reset(content)
    setProblem(next.problem)
    editor.chain().setMeta('addToHistory', false).setContent(next.doc, { emitUpdate: false }).run()
  }, [compact, content, echo, editor])

  const slashMatches = useMemo(() => {
    if (!menu || menu.kind !== 'slash') return []
    const q = menu.query.toLowerCase()
    const items = compact
      ? slashItems.filter(
          (item) =>
            !item.aliases.some((alias) =>
              ['run', 'csv', 'chart', 'link', 'play', 'remote', 'script'].includes(alias)
            )
        )
      : slashItems
    return items.filter(
      (item) =>
        !q ||
        item.title.toLowerCase().includes(q) ||
        item.aliases.some((alias) => alias.startsWith(q)) ||
        item.group.toLowerCase().startsWith(q)
    )
  }, [compact, menu])

  const wikiMatches = useMemo(() => {
    if (!menu || menu.kind !== 'wiki') return []
    return filterPageHits(trees, menu.query)
  }, [menu, trees])

  const applySlash = useCallback(
    (item: SlashItem): void => {
      if (!editor || !menu) return
      editor.chain().focus().deleteRange({ from: menu.from, to: menu.to }).run()
      item.run(editor)
      setMenu(null)
    },
    [editor, menu]
  )

  const applyWiki = useCallback(
    (pageIdToLink: string): void => {
      if (!editor || !menu) return
      editor
        .chain()
        .focus()
        .deleteRange({ from: menu.from, to: menu.to })
        .insertContent({ type: 'pageLink', attrs: { pageId: pageIdToLink } })
        .run()
      setMenu(null)
    },
    [editor, menu]
  )

  useEffect(() => {
    if (restoreFocus && editor) editor.commands.focus()
  }, [editor, restoreFocus])

  const doc = editor?.state.doc
  const findHits = useMemo(() => {
    if (!editor || !doc || !findQuery) return [] as Array<{ from: number; to: number }>
    const needle = matchCase ? findQuery : findQuery.toLowerCase()
    const hits: Array<{ from: number; to: number }> = []
    doc.descendants((node, pos) => {
      if (!node.isText || !node.text) return
      const hay = matchCase ? node.text : node.text.toLowerCase()
      let start = 0
      while (start < hay.length) {
        const at = hay.indexOf(needle, start)
        if (at < 0) break
        hits.push({ from: pos + at, to: pos + at + findQuery.length })
        start = at + Math.max(1, needle.length)
      }
    })
    return hits
  }, [doc, editor, findQuery, matchCase])

  const selectHit = useCallback(
    (index: number) => {
      if (!editor || findHits.length === 0) return
      const next = ((index % findHits.length) + findHits.length) % findHits.length
      const hit = findHits[next]
      if (!hit) return
      setFindIndex(next)
      const selection = TextSelection.create(editor.state.doc, hit.from, hit.to)
      editor.view.dispatch(editor.state.tr.setSelection(selection).scrollIntoView())
    },
    [editor, findHits]
  )

  useEffect(() => {
    if (findOpen && findQuery) selectHit(0)
    // only jump when the query itself changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [findQuery, matchCase, findOpen])

  useEffect(() => {
    if (!active || compact) return
    const onKey = (event: KeyboardEvent): void => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return
      const key = event.key.toLowerCase()
      if (key === 'f') {
        event.preventDefault()
        event.stopPropagation()
        setFindOpen(true)
        return
      }
      // Only when the text itself has focus, not a run block, grid, title, or the find field.
      if (key !== 'd' || !editor?.isEditable || !editor.view.hasFocus()) return
      event.preventDefault()
      event.stopPropagation()
      const { selection } = editor.state
      const { $from } = selection
      const block =
        $from.depth >= 1
          ? { node: $from.node(1), pos: $from.after(1) }
          : selection instanceof NodeSelection
            ? { node: selection.node, pos: selection.to }
            : null
      if (!block) return
      // The copy gets no blockId; it is given a fresh one when first opened or popped out.
      editor.commands.insertContentAt(block.pos, withoutBlockIds(block.node.toJSON()))
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [active, compact, editor])

  useEffect(() => {
    menuKeysRef.current = (event) => {
      if (!menu) return false
      if (event.key === 'Escape') {
        setMenu(null)
        return true
      }
      const count = menu.kind === 'slash' ? slashMatches.length : wikiMatches.length
      if (count === 0) return false
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        const delta = event.key === 'ArrowDown' ? 1 : -1
        setMenu((current) =>
          current ? { ...current, index: (current.index + delta + count) % count } : current
        )
        return true
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        if (menu.kind === 'slash') applySlash(slashMatches[menu.index] ?? slashMatches[0])
        else applyWiki((wikiMatches[menu.index] ?? wikiMatches[0]).page.id)
        return true
      }
      return false
    }
  })

  const lookUpSpelling = (event: React.MouseEvent): void => {
    setSpell(null)
    if (!editor || !spellcheck || !editor.isEditable) return
    const hit = editor.view.posAtCoords({ left: event.clientX, top: event.clientY })
    if (!hit) return
    const $pos = editor.state.doc.resolve(hit.pos)
    const parent = $pos.parent
    if (!parent.isTextblock || parent.type.spec.code) return
    const found = wordAt(
      parent.textBetween(0, parent.content.size, undefined, '\ufffc'),
      $pos.parentOffset
    )
    if (!found || !window.api.spelling.isMisspelled(found.word)) return
    setSpell({
      word: found.word,
      from: $pos.start() + found.from,
      to: $pos.start() + found.to,
      suggestions: window.api.spelling.suggestions(found.word).slice(0, 6)
    })
  }

  const replaceWord = (hit: SpellHit, word: string): void => {
    if (!editor) return
    const { state } = editor
    if (hit.to > state.doc.content.size || state.doc.textBetween(hit.from, hit.to) !== hit.word) {
      return
    }
    editor.view.dispatch(state.tr.insertText(word, hit.from, hit.to))
    editor.commands.focus()
  }

  return (
    <div className="relative">
      {findOpen && !compact ? (
        <div className="paper-float absolute top-0 right-0 z-20 flex items-center gap-1 p-2">
          <Input
            autoFocus
            value={findQuery}
            onChange={(event) => {
              setFindQuery(event.target.value)
              setFindIndex(0)
            }}
            placeholder="Find"
            className="h-8 w-44"
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                selectHit(findIndex + (event.shiftKey ? -1 : 1))
              }
              if (event.key === 'Escape') setFindOpen(false)
            }}
          />
          <span className="font-mono text-[11px] text-muted-foreground">
            {findQuery ? `${findHits.length === 0 ? 0 : findIndex + 1}/${findHits.length}` : '0/0'}
          </span>
          <Button
            type="button"
            variant={matchCase ? 'secondary' : 'ghost'}
            size="icon"
            className="size-8"
            aria-label="Match case"
            onClick={() => setMatchCase((value) => !value)}
          >
            <CaseSensitive className="size-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8"
            aria-label="Previous"
            onClick={() => selectHit(findIndex - 1)}
          >
            <ChevronUp className="size-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8"
            aria-label="Next"
            onClick={() => selectHit(findIndex + 1)}
          >
            <ChevronDown className="size-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8"
            aria-label="Close find"
            onClick={() => setFindOpen(false)}
          >
            <X className="size-4" />
          </Button>
        </div>
      ) : null}
      {problem ? (
        <p
          role="alert"
          className="mb-3 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-[13px] text-destructive"
        >
          Paper can’t read all of this page ({problem}). It is open read-only so nothing gets
          overwritten.
        </p>
      ) : null}
      {compact ? (
        <div spellCheck={spellcheck}>
          <EditorContent editor={editor} />
        </div>
      ) : (
        <ContextMenu
          onOpenChange={(open) => {
            if (!open) setSpell(null)
          }}
        >
          <ContextMenuTrigger asChild>
            <div spellCheck={spellcheck} onContextMenu={lookUpSpelling}>
              <EditorContent editor={editor} />
            </div>
          </ContextMenuTrigger>
          <ContextMenuContent className="w-auto min-w-0 p-1.5">
            {spell ? (
              <>
                {spell.suggestions.map((word) => (
                  <ContextMenuItem key={word} onSelect={() => replaceWord(spell, word)}>
                    {word}
                  </ContextMenuItem>
                ))}
                <ContextMenuItem
                  onSelect={() => {
                    api.app
                      .addToDictionary({ word: spell.word })
                      .catch((cause) => showError(errorText(cause, 'Could not add the word')))
                  }}
                >
                  Add to dictionary
                </ContextMenuItem>
                <ContextMenuSeparator />
              </>
            ) : null}
            <div className="flex items-center gap-0.5">
              <ContextMenuItem
                disabled={!editable}
                className={cn(
                  'size-8 justify-center p-0 font-serif text-[15px] font-bold',
                  editor?.isActive('bold') && 'bg-accent'
                )}
                onSelect={() => editor?.chain().focus().toggleBold().run()}
              >
                B
              </ContextMenuItem>
              <ContextMenuItem
                disabled={!editable}
                className={cn(
                  'size-8 justify-center p-0 font-serif text-[15px] italic',
                  editor?.isActive('italic') && 'bg-accent'
                )}
                onSelect={() => editor?.chain().focus().toggleItalic().run()}
              >
                I
              </ContextMenuItem>
              <ContextMenuItem
                disabled={!editable}
                className={cn(
                  'size-8 justify-center p-0 font-serif text-[15px] underline decoration-[1.5px] underline-offset-2',
                  editor?.isActive('underline') && 'bg-accent'
                )}
                onSelect={() => editor?.chain().focus().toggleMark('underline').run()}
              >
                U
              </ContextMenuItem>
              <ContextMenuItem
                disabled={!editable}
                className={cn(
                  'size-8 justify-center p-0 font-serif text-[15px] line-through',
                  editor?.isActive('strike') && 'bg-accent'
                )}
                onSelect={() => editor?.chain().focus().toggleStrike().run()}
              >
                S
              </ContextMenuItem>
              <ContextMenuItem
                disabled={!editable}
                className={cn(
                  'size-8 justify-center p-0 font-mono text-[13px]',
                  editor?.isActive('code') && 'bg-accent'
                )}
                onSelect={() => editor?.chain().focus().toggleCode().run()}
              >
                {'</>'}
              </ContextMenuItem>
            </div>
            <div className="mt-1 flex items-center justify-between">
              {TEXT_COLORS.map((item) => (
                <ContextMenuItem
                  key={`fg-${item.label}`}
                  disabled={!editable}
                  title={item.label}
                  className="size-6 justify-center rounded-md p-0"
                  onSelect={() => {
                    if (!editor) return
                    if (!item.value) editor.chain().focus().unsetMark('textColor').run()
                    else editor.chain().focus().setMark('textColor', { color: item.value }).run()
                  }}
                >
                  <span
                    className="flex size-4 items-center justify-center rounded-full text-[10px] font-semibold"
                    style={{
                      color: item.value || 'var(--foreground)',
                      boxShadow:
                        'inset 0 0 0 1px color-mix(in oklab, var(--foreground) 18%, transparent)'
                    }}
                  >
                    A
                  </span>
                </ContextMenuItem>
              ))}
            </div>
            <div className="mt-0.5 flex items-center justify-between">
              {HIGHLIGHT_COLORS.map((item) => (
                <ContextMenuItem
                  key={`bg-${item.label}`}
                  disabled={!editable}
                  title={item.label}
                  className="size-6 justify-center rounded-md p-0"
                  onSelect={() => {
                    if (!editor) return
                    if (!item.value) editor.chain().focus().unsetMark('highlightColor').run()
                    else
                      editor.chain().focus().setMark('highlightColor', { color: item.value }).run()
                  }}
                >
                  <span
                    className="size-4 rounded-sm"
                    style={{
                      background: item.value || 'transparent',
                      boxShadow:
                        'inset 0 0 0 1px color-mix(in oklab, var(--foreground) 18%, transparent)'
                    }}
                  />
                </ContextMenuItem>
              ))}
            </div>
            <ContextMenuSeparator className="-mx-1.5 my-1.5" />
            <div className="flex items-center">
              <ContextMenuItem
                className="h-7 flex-1 justify-center px-0"
                onSelect={() => document.execCommand('copy')}
              >
                Copy
              </ContextMenuItem>
              <ContextMenuItem
                className="h-7 flex-1 justify-center px-0"
                disabled={!editable}
                onSelect={() => document.execCommand('cut')}
              >
                Cut
              </ContextMenuItem>
              <ContextMenuItem
                className="h-7 flex-1 justify-center px-0"
                disabled={!editable}
                onSelect={() => document.execCommand('paste')}
              >
                Paste
              </ContextMenuItem>
            </div>
          </ContextMenuContent>
        </ContextMenu>
      )}
      {editable && menu && menu.kind === 'slash' && slashMatches.length > 0 ? (
        <div
          className="absolute z-20 max-h-64 w-56 overflow-y-auto rounded-lg border bg-popover py-1 shadow-md"
          style={{ top: menu.top, left: menu.left }}
          onWheel={(event) => event.stopPropagation()}
          onMouseDown={(event) => event.preventDefault()}
        >
          {slashMatches.map((item, index) => {
            const prev = slashMatches[index - 1]
            return (
              <div key={item.title}>
                {item.group !== prev?.group ? (
                  <p className="px-3 pt-2 pb-1 text-[10px] font-medium tracking-[0.14em] text-muted-foreground uppercase">
                    {item.group}
                  </p>
                ) : null}
                <button
                  type="button"
                  className={cn(
                    'flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm',
                    index === menu.index ? 'bg-accent' : 'hover:bg-accent/70'
                  )}
                  onMouseDown={(event) => {
                    event.preventDefault()
                    applySlash(item)
                  }}
                >
                  <span className="text-muted-foreground">
                    {item.icon ?? <FileText className="size-3.5" />}
                  </span>
                  {item.title}
                </button>
              </div>
            )
          })}
        </div>
      ) : null}
      {editable && menu && menu.kind === 'wiki' ? (
        <div
          className="absolute z-20 w-80 overflow-hidden rounded-lg border bg-popover shadow-md"
          style={{ top: menu.top, left: menu.left }}
          onMouseDown={(event) => event.preventDefault()}
        >
          <PagePickList
            items={wikiMatches}
            index={menu.index}
            onPick={(item) => applyWiki(item.page.id)}
          />
        </div>
      ) : null}
    </div>
  )
}
