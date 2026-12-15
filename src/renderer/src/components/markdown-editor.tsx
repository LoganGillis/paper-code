import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Placeholder from '@tiptap/extension-placeholder'
import Typography from '@tiptap/extension-typography'
import type { Editor } from '@tiptap/react'
import { getSchema, type AnyExtension } from '@tiptap/core'
import type { Schema } from '@tiptap/pm/model'
import { TextSelection } from '@tiptap/pm/state'
import type { EditorProps } from '@tiptap/pm/view'
import { CaseSensitive, ChevronDown, ChevronUp, X } from 'lucide-react'
import 'katex/dist/katex.min.css'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ChartEmbed } from '@/components/md-chart-embed'
import { CsvEmbed } from '@/components/md-csv-embed'
import { PageLink } from '@/components/md-page-link'
import { RunnableCode } from '@/components/md-run-block'
import { ScriptRun } from '@/components/md-script-run'
import { PaperCallout } from '@/components/md-callout'
import { PaperCodeBlock } from '@/components/md-code-block'
import { PaperInlineDate } from '@/components/md-date'
import { PaperImageView } from '@/components/md-image'
import { BlockHandle, type BlockHandleApi } from '@/components/md-block-handle'
import { LinkBubble } from '@/components/md-link-bubble'
import { SelectionBubble } from '@/components/md-selection-bubble'
import { KATEX_OPTIONS, MathEditor, type MathTarget } from '@/components/md-math-editor'
import { SlashMenu } from '@/components/md-slash'
import { TableTools } from '@/components/md-table-tools'
import { PaperTableOfContents } from '@/components/md-toc'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import { PagePickList } from '@/components/page-picker'
import { fixDuplicateBlockIds } from '@/lib/block-ids'
import { BlockKeys } from '@/lib/block-keys'
import { blockShortcuts } from '@/lib/block-shortcuts'
import { PaperPlaceholder } from '@/lib/markdown-placeholder'
import { createEchoGuard } from '@/lib/echo-guard'
import { imageFiles } from '@/lib/image-data'
import { insertImageFiles } from '@/lib/image-insert'
import { linkAtSelection, place, type LinkTarget } from '@/lib/link-target'
import { openLink } from '@/lib/links'
import { modSymbol } from '@/lib/platform'
import { HIGHLIGHT_COLORS, TEXT_COLORS, cleanPastedSlice, loadDoc } from '@/lib/markdown-doc'
import { docCover } from '@/lib/page-cover'
import { HighlightColor, TextColor } from '@/lib/markdown-marks'
import { insertBlock } from '@/lib/md-commands'
import { markdownBlocks, tableFromGrid, tsvGrid } from '@/lib/md-paste'
import {
  BlockMath,
  Column,
  Columns,
  DetailsContent,
  DocCover,
  DetailsSummary,
  InlineMath,
  PaperDetails,
  PaperTableCell,
  PaperTableHeader,
  PaperTaskItem,
  Subscript,
  Superscript,
  Table,
  TableRow,
  TaskList
} from '@/lib/md-schema'
import { errorText, showError } from '@/lib/notify'
import { filterPageHits } from '@/lib/pages'
import { setRunContext } from '@/lib/run-context'
import { SLASH_ITEMS, type SlashActions, type SlashItem } from '@/lib/slash-items'
import { filterSlash } from '@/lib/slash-menu'
import { wordAt } from '@/lib/spell-word'
import { tableAtSelection, type TableTarget } from '@/lib/table-target'
import { cn } from '@/lib/utils'
import { useWorkspace } from '@/lib/workspace'
import { api } from '@/lib/rpc'

type Menu = {
  query: string
  from: number
  to: number
  index: number
  top: number
  /** Where the menu's bottom goes when it opens above the caret. */
  above: number
  left: number
  kind: 'slash' | 'wiki'
}

type SpellHit = { word: string; from: number; to: number; suggestions: string[] }

type MathClick = (kind: 'inline' | 'block', pos: number, latex: string) => void

/** Per-editor callbacks the schema-level extensions reach back through. */
type EditorHooks = {
  editMath: MathClick
  setEditMath: (handler: MathClick) => void
  openBlockMenu: () => void
  setOpenBlockMenu: (handler: () => void) => void
}

function createHooks(): EditorHooks {
  const hooks: EditorHooks = {
    editMath: () => undefined,
    setEditMath: (handler) => {
      hooks.editMath = handler
    },
    openBlockMenu: () => undefined,
    setOpenBlockMenu: (handler) => {
      hooks.openBlockMenu = handler
    }
  }
  return hooks
}

function editorExtensions(
  compact: boolean,
  placeholder: string,
  hooks?: EditorHooks
): AnyExtension[] {
  if (compact) {
    return [
      StarterKit.configure({ heading: { levels: [1, 2, 3] } }),
      Typography,
      Placeholder.configure({ placeholder })
    ]
  }
  const mathClick =
    (kind: 'inline' | 'block') =>
    (node: { attrs: Record<string, unknown> }, pos: number): void =>
      hooks?.editMath(kind, pos, String(node.attrs.latex ?? ''))
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      codeBlock: false,
      dropcursor: {
        color: 'var(--page-accent, currentColor)',
        width: 2,
        class: 'paper-dropcursor'
      },
      link: {
        openOnClick: false,
        autolink: true,
        linkOnPaste: true,
        defaultProtocol: 'https'
      }
    }),
    // `^2` stays as typed: superscript and equations have their own syntax here.
    Typography.configure({ superscriptTwo: false, superscriptThree: false }),
    PaperPlaceholder.configure({ placeholder }),
    PaperCodeBlock,
    RunnableCode,
    CsvEmbed,
    ChartEmbed,
    PageLink,
    ScriptRun,
    TextColor,
    HighlightColor,
    TaskList,
    PaperTaskItem,
    Table.configure({ resizable: true, cellMinWidth: 60, allowTableNodeSelection: true }),
    TableRow,
    PaperTableHeader,
    PaperTableCell,
    PaperDetails,
    DetailsSummary,
    DetailsContent,
    PaperCallout,
    Columns,
    Column,
    PaperImageView,
    PaperTableOfContents,
    PaperInlineDate,
    InlineMath.configure({ katexOptions: KATEX_OPTIONS, onClick: mathClick('inline') }),
    BlockMath.configure({ katexOptions: KATEX_OPTIONS, onClick: mathClick('block') }),
    Subscript,
    Superscript,
    DocCover,
    BlockKeys,
    blockShortcuts(() => hooks?.openBlockMenu())
  ]
}

/** The doc as stored: without a cover, the doc carries no attrs, as before covers existed. */
function docJson(editor: Editor): string {
  const json = editor.getJSON()
  if (json.attrs && json.attrs.cover == null) delete json.attrs
  return JSON.stringify(json)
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

function ancestorNamed(editor: Editor, names: string[]): boolean {
  const { $from } = editor.state.selection
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    if (names.includes($from.node(depth).type.name)) return true
  }
  return false
}

function slashQuery(editor: Editor): { query: string; from: number; to: number } | null {
  const { $from } = editor.state.selection
  if ($from.parent.type.name !== 'paragraph') return null
  const text = $from.parent.textBetween(0, $from.parentOffset, undefined, '\ufffc')
  const match = text.match(/(?:^|\s)\/([a-z0-9][a-z0-9 -]{0,23})?$/i)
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

const sameLink = (a: LinkTarget | null, b: LinkTarget | null): boolean =>
  a === b ||
  (!!a &&
    !!b &&
    a.from === b.from &&
    a.to === b.to &&
    a.href === b.href &&
    a.top === b.top &&
    a.left === b.left &&
    a.editing === b.editing)

const sameTable = (a: TableTarget | null, b: TableTarget | null): boolean =>
  a === b || (!!a && !!b && a.key === b.key && a.top === b.top && a.left === b.left)

export type MarkdownEditorApi = {
  /** Sets the page's cover (null removes it) as an undoable edit. */
  setCover: (cover: string | null) => void
  /** Puts the caret at the start of the text. */
  focusStart: () => void
}

export function MarkdownEditor({
  ref,
  onCover,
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
  ref?: React.Ref<MarkdownEditorApi>
  /** Told the cover stored on the doc whenever it changes. */
  onCover?: (cover: string | null) => void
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
  const { trees, pagesById, refreshTree } = useWorkspace()
  const [initial] = useState(() => loadDoc(content, schemaFor(compact)))
  const [problem, setProblem] = useState<string | null>(initial.problem)
  const [echo] = useState(() => createEchoGuard(content))
  const editable = !readOnly && !problem
  const [hooks] = useState(createHooks)
  const extensions = useMemo(
    () => editorExtensions(compact, placeholder, hooks),
    [compact, placeholder, hooks]
  )
  const container = useRef<HTMLDivElement>(null)
  const [link, setLink] = useState<LinkTarget | null>(null)
  const [table, setTable] = useState<TableTarget | null>(null)
  const [math, setMath] = useState<MathTarget | null>(null)
  const linkEditRef = useRef(false)
  const [spell, setSpell] = useState<SpellHit | null>(null)
  const [findOpen, setFindOpen] = useState(false)
  const [findQuery, setFindQuery] = useState('')
  const [findIndex, setFindIndex] = useState(0)
  const [matchCase, setMatchCase] = useState(false)
  const [menu, setMenu] = useState<Menu | null>(null)
  const activeRef = useRef(active)
  const handleRef = useRef<BlockHandleApi>(null)
  const menuKeysRef = useRef<(event: KeyboardEvent) => boolean>(() => false)

  // The slash and [[ menus follow the caret, and only while this editor has focus in the open pane.
  const refreshMenu = (instance: Editor): void => {
    const box = container.current
    if (!compact && box && activeRef.current && !instance.isDestroyed) {
      const focused = instance.view.hasFocus()
      const nextLink = focused && !linkEditRef.current ? linkAtSelection(instance, box) : null
      if (!linkEditRef.current)
        setLink((current) => (sameLink(current, nextLink) ? current : nextLink))
      const nextTable = focused && instance.isEditable ? tableAtSelection(instance, box) : null
      setTable((current) => (sameTable(current, nextTable) ? current : nextTable))
    }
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
    const parent = (container.current ?? instance.view.dom).getBoundingClientRect()
    setMenu((current) => ({
      ...next,
      index:
        current?.kind === next.kind && current.from === next.from && current.query === next.query
          ? current.index
          : 0,
      top: coords.bottom - parent.top + 6,
      above: coords.top - parent.top - 6,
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
      transformPasted: (slice) => cleanPastedSlice(slice),
      handleClick: compact
        ? undefined
        : (_view, _pos, event) => {
            // Links open on ⌘-click (Ctrl-click) while editing, and on a plain click when locked.
            const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null
            if (!anchor || event.button !== 0) return false
            if (!(event.metaKey || event.ctrlKey)) return false
            event.preventDefault()
            openLink(anchor.getAttribute('href') ?? '')
            return true
          },
      handlePaste: compact ? undefined : (view, event) => pasteRef.current(view, event),
      handleDrop: compact
        ? undefined
        : (view, event, _slice, moved) => {
            if (moved || !view.editable) return false
            const files = imageFiles(event.dataTransfer?.files)
            if (files.length === 0 || !editorRef.current) return false
            event.preventDefault()
            const at = view.posAtCoords({ left: event.clientX, top: event.clientY })
            void insertImageFiles(editorRef.current, files, at?.pos)
            return true
          }
    }),
    [compact]
  )
  const editorRef = useRef<Editor | null>(null)
  const pasteRef = useRef<(view: Editor['view'], event: ClipboardEvent) => boolean>(() => false)

  const editor = useEditor({
    extensions,
    content: initial.doc,
    editable,
    editorProps,
    onCreate: ({ editor: instance }) => {
      editorRef.current = instance as Editor
      const stored = instance.state.doc.attrs.cover
      setCover(typeof stored === 'string' ? stored : null)
      const fix = fixDuplicateBlockIds(instance.state)
      if (fix) instance.view.dispatch(fix.setMeta('addToHistory', false))
    },
    onTransaction: ({ editor: instance }) => {
      refreshMenu(instance)
      const next = instance.state.doc.attrs.cover
      setCover(typeof next === 'string' ? next : null)
    },
    onUpdate: ({ editor: instance, transaction, appendedTransactions }) => {
      // setEditable reports an update without a change.
      if (!transaction.docChanged && appendedTransactions.length === 0) return
      if (!editable || !instance.isEditable) return
      const json = docJson(instance)
      echo.sent(json)
      onChange(json)
    }
  })

  const [cover, setCover] = useState<string | null>(null)
  useEffect(() => {
    onCover?.(cover)
  }, [cover, onCover])

  useImperativeHandle(
    ref,
    () => ({
      setCover: (next) => {
        if (!editor?.isEditable) return
        editor.view.dispatch(editor.state.tr.setDocAttribute('cover', next))
      },
      focusStart: () => editor?.commands.focus('start')
    }),
    [editor]
  )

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
    if (docJson(editor) === content) return
    const next = loadDoc(content, schemaFor(compact))
    echo.reset(content)
    setProblem(next.problem)
    // setContent keeps the old doc's attrs, so the cover is carried over by hand.
    editor
      .chain()
      .setMeta('addToHistory', false)
      .setContent(next.doc, { emitUpdate: false })
      .command(({ tr }) => {
        tr.setDocAttribute('cover', docCover(next.doc))
        return true
      })
      .run()
  }, [compact, content, echo, editor])

  const slashMatches = useMemo(() => {
    if (!menu || menu.kind !== 'slash' || !editor) return []
    return filterSlash(SLASH_ITEMS, menu.query, {
      compact,
      inCell: ancestorNamed(editor, ['tableCell', 'tableHeader']),
      inColumn: ancestorNamed(editor, ['column'])
    })
  }, [compact, editor, menu])

  const wikiMatches = useMemo(() => {
    if (!menu || menu.kind !== 'wiki') return []
    return filterPageHits(trees, menu.query)
  }, [menu, trees])

  const placeAtCaret = useCallback((): { top: number; left: number } => {
    const box = container.current
    if (!editor || !box) return { top: 0, left: 0 }
    const coords = editor.view.coordsAtPos(editor.state.selection.from)
    const outer = box.getBoundingClientRect()
    return {
      top: coords.bottom - outer.top + 6,
      left: Math.max(0, Math.min(coords.left - outer.left, outer.width - 360))
    }
  }, [editor])

  const addSubPage = useCallback(async (): Promise<void> => {
    if (!editor || !spaceId) return
    const folderId = (pageId && pagesById[pageId]?.folderId) || null
    try {
      const created = await api.pages.create({
        spaceId,
        folderId,
        type: 'markdown',
        title: 'Untitled'
      })
      await refreshTree(spaceId)
      if (editor.isDestroyed || !editor.isEditable) return
      editor
        .chain()
        .focus()
        .insertContent([
          { type: 'pageLink', attrs: { pageId: created.id } },
          { type: 'text', text: ' ' }
        ])
        .run()
    } catch (cause) {
      showError(errorText(cause, 'Could not create the page'))
    }
  }, [editor, pageId, pagesById, refreshTree, spaceId])

  const slashActions = useMemo<SlashActions>(
    () => ({
      editMath: (kind) => setMath({ kind, pos: null, latex: '', ...placeAtCaret() }),
      addSubPage: () => void addSubPage()
    }),
    [addSubPage, placeAtCaret]
  )

  const saveMath = (target: MathTarget, latex: string): void => {
    setMath(null)
    if (!editor) return
    const type = target.kind === 'inline' ? 'inlineMath' : 'blockMath'
    if (target.pos === null) {
      if (latex) insertBlock(editor, { type, attrs: { latex } })
      else editor.commands.focus()
      return
    }
    const node = editor.state.doc.nodeAt(target.pos)
    if (!node || node.type.name !== type) return
    const chain = editor.chain().focus()
    if (!latex) chain.deleteRange({ from: target.pos, to: target.pos + node.nodeSize }).run()
    else
      chain
        .command(({ tr }) => {
          tr.setNodeMarkup(target.pos!, undefined, { ...node.attrs, latex })
          return true
        })
        .run()
  }

  const applySlash = useCallback(
    (item: SlashItem): void => {
      if (!editor || !menu) return
      editor.chain().focus().deleteRange({ from: menu.from, to: menu.to }).run()
      item.run(editor, slashActions)
      setMenu(null)
    },
    [editor, menu, slashActions]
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
      if (key !== 'f') return
      event.preventDefault()
      event.stopPropagation()
      setFindOpen(true)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [active, compact, editor])

  useEffect(() => {
    hooks.setOpenBlockMenu(() => handleRef.current?.openMenu())
    hooks.setEditMath((kind, pos, latex) => {
      if (!editor?.isEditable) return
      const dom = editor.view.nodeDOM(pos)
      const box = container.current
      if (!(dom instanceof HTMLElement) || !box) return
      const rect = dom.getBoundingClientRect()
      const outer = box.getBoundingClientRect()
      setMath({
        kind,
        pos,
        latex,
        top: rect.bottom - outer.top + 6,
        left: Math.max(0, Math.min(rect.left - outer.left, outer.width - 360))
      })
    })
    pasteRef.current = (view, event) => {
      if (!editor || !view.editable) return false
      const data = event.clipboardData
      if (!data) return false
      const files = imageFiles(data.files)
      if (files.length > 0) {
        event.preventDefault()
        void insertImageFiles(editor, files)
        return true
      }
      const { $from } = view.state.selection
      if ($from.parent.type.spec.code) return false
      const html = data.getData('text/html')
      const text = data.getData('text/plain')
      if (!text || /<table[\s>]/i.test(html) || html.includes('data-pm-slice')) {
        return false
      }
      if (ancestorNamed(editor, ['tableCell', 'tableHeader'])) return false
      const grid = tsvGrid(text)
      if (grid) {
        editor.chain().focus().insertContent(tableFromGrid(grid)).run()
        return true
      }
      if (html) return false
      const blocks = markdownBlocks(text)
      if (!blocks) return false
      return editor.chain().focus().insertContent(blocks).run()
    }
  })

  useEffect(() => {
    menuKeysRef.current = (event) => {
      if (
        !compact &&
        editor?.isEditable &&
        (event.metaKey || event.ctrlKey) &&
        !event.altKey &&
        !event.shiftKey &&
        event.key.toLowerCase() === 'k'
      ) {
        // ⌘K links the selection (or edits the link at the caret); with nothing selected it is
        // left for page search.
        const box = container.current
        const { from, to } = editor.state.selection
        const current = box ? linkAtSelection(editor, box) : null
        if (!box || (from === to && !current)) return false
        event.preventDefault()
        event.stopPropagation()
        linkEditRef.current = true
        setLink(
          current ? { ...current, editing: true } : place(editor.view, box, from, to, '', true)
        )
        return true
      }
      if (!menu) return false
      if (event.key === 'Escape') {
        setMenu(null)
        return true
      }
      const count = menu.kind === 'slash' ? slashMatches.length : wikiMatches.length
      if (count === 0) return false
      if (menu.kind === 'slash' && (event.key === 'Home' || event.key === 'End')) {
        setMenu((current) =>
          current ? { ...current, index: event.key === 'Home' ? 0 : count - 1 } : current
        )
        return true
      }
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

  const closeLink = (): void => {
    linkEditRef.current = false
    setLink(null)
  }

  const editLink = (): void => {
    const box = container.current
    if (!editor || !box) return
    const { from, to } = editor.state.selection
    const current = linkAtSelection(editor, box)
    if (from === to && !current) return
    linkEditRef.current = true
    setLink(current ? { ...current, editing: true } : place(editor.view, box, from, to, '', true))
  }

  return (
    <div className={compact ? 'relative' : 'paper-md relative -ml-10 pl-10'} ref={container}>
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
              <ContextMenuItem
                disabled={!editable}
                title="Superscript"
                className={cn(
                  'size-8 justify-center p-0 font-serif text-[14px]',
                  editor?.isActive('superscript') && 'bg-accent'
                )}
                onSelect={() => editor?.chain().focus().toggleMark('superscript').run()}
              >
                x<sup>2</sup>
              </ContextMenuItem>
              <ContextMenuItem
                disabled={!editable}
                title="Subscript"
                className={cn(
                  'size-8 justify-center p-0 font-serif text-[14px]',
                  editor?.isActive('subscript') && 'bg-accent'
                )}
                onSelect={() => editor?.chain().focus().toggleMark('subscript').run()}
              >
                x<sub>2</sub>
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
            <ContextMenuItem
              disabled={!editable}
              className="mt-1 h-7 justify-between px-2"
              onSelect={() => {
                const box = container.current
                if (!editor || !box) return
                const { from, to } = editor.state.selection
                const current = linkAtSelection(editor, box)
                if (from === to && !current) return
                linkEditRef.current = true
                setLink(
                  current
                    ? { ...current, editing: true }
                    : place(editor.view, box, from, to, '', true)
                )
              }}
            >
              Link
              <span className="text-[11px] text-muted-foreground">{modSymbol()} K</span>
            </ContextMenuItem>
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
        <SlashMenu
          items={slashMatches}
          index={Math.min(menu.index, slashMatches.length - 1)}
          filtering={menu.query.trim().length > 0}
          top={menu.top}
          above={menu.above}
          left={menu.left}
          onPick={applySlash}
          onHover={(index) => setMenu((current) => (current ? { ...current, index } : current))}
        />
      ) : null}
      {editor && link && !menu && !math ? (
        <LinkBubble editor={editor} target={link} onClose={closeLink} />
      ) : null}
      {editor && editable && active && !compact ? (
        <BlockHandle ref={handleRef} editor={editor} box={container} />
      ) : null}
      {editor && editable && active && !compact && !link && !menu && !math ? (
        <SelectionBubble editor={editor} box={container} onLink={editLink} />
      ) : null}
      {editor && editable && table && !menu && !math ? (
        <TableTools editor={editor} target={table} />
      ) : null}
      {editor && editable && math ? (
        <MathEditor
          key={`${math.kind}-${math.pos}`}
          target={math}
          onSave={(latex) => saveMath(math, latex)}
          onRemove={() => saveMath(math, '')}
          onClose={() => {
            setMath(null)
            editor.commands.focus()
          }}
        />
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
