import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { transform } from 'sucrase'
import CodeMirror from '@uiw/react-codemirror'
import { javascript } from '@codemirror/lang-javascript'
import { json } from '@codemirror/lang-json'
import { EditorView, keymap } from '@codemirror/view'
import { Prec } from '@codemirror/state'
import { definitionAt, importSpecAt, renameAt } from '@shared/js-refs'
import { resolvePage } from '@shared/helpers/csv'
import { jsonErrorAt } from '@shared/json-text'
import { linter, lintGutter, type Diagnostic } from '@codemirror/lint'
import { errorText, showError } from '@/lib/notify'
import { useIntellisense } from '@/lib/intellisense/use-intellisense'
import { intellisenseTheme } from '@/lib/intellisense/theme'
import { specTypes } from '@/lib/page-specs'
import { useWorkspace } from '@/lib/workspace'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { search } from '@codemirror/search'
import { tags } from '@lezer/highlight'
import type { IconColorId } from '@shared/icons'
import { ICON_ACCENT } from '@shared/icons'
import { FindBar } from '@/components/find-bar'
import { useTheme } from '@/components/theme-provider'
import { cn } from '@/lib/utils'

function mix(accent: string, into: string, amount: number): string {
  return `color-mix(in oklab, ${accent} ${amount}%, ${into})`
}

function paperHighlight(dark: boolean, accent: string): HighlightStyle {
  const ink = dark ? '#ece4d6' : '#32281f'
  const keyword = dark ? mix(accent, ink, 42) : accent
  const fn = dark ? mix(accent, '#c9b08b', 32) : mix(accent, '#5c4630', 55)
  return HighlightStyle.define([
    { tag: tags.comment, color: dark ? '#9a8f7c' : '#8a7d6b', fontStyle: 'italic' },
    { tag: tags.keyword, color: keyword },
    { tag: tags.string, color: dark ? '#b7c99a' : '#4d6b3c' },
    { tag: tags.number, color: dark ? '#d7b46a' : '#8a5a18' },
    { tag: tags.function(tags.variableName), color: fn },
    { tag: tags.typeName, color: dark ? '#c4a882' : '#6b5340' },
    { tag: tags.bool, color: keyword },
    { tag: tags.operator, color: dark ? '#c4b8a8' : '#5c5248' },
    { tag: tags.definition(tags.variableName), color: dark ? '#e6dcc8' : '#3a2f26' }
  ])
}

const runHandlers = new WeakMap<EditorView, () => void>()
const navHandlers = new WeakMap<EditorView, (view: EditorView, pos: number) => void>()

// ⌘-click (Ctrl-click) opens the page a string names, or jumps to a definition.
const navClick = EditorView.domEventHandlers({
  mousedown(event, view) {
    if (event.button !== 0 || !(event.metaKey || event.ctrlKey)) return false
    const navigate = navHandlers.get(view)
    const pos = view.posAtCoords({ x: event.clientX, y: event.clientY })
    if (!navigate || pos == null) return false
    event.preventDefault()
    navigate(view, pos)
    return true
  }
})

// A held ⌘↵ repeats the keydown; only the first one runs.
const runOnce = Prec.highest(
  EditorView.domEventHandlers({
    keydown(event) {
      if (!event.repeat || event.key !== 'Enter' || !(event.metaKey || event.ctrlKey)) return false
      event.preventDefault()
      event.stopPropagation()
      return true
    }
  })
)

const runKeymap = Prec.highest(
  keymap.of([
    {
      key: 'Mod-Enter',
      preventDefault: true,
      stopPropagation: true,
      run: (view) => {
        runHandlers.get(view)?.()
        return true
      }
    }
  ])
)

function paperTheme(dark: boolean, accent: string): ReturnType<typeof EditorView.theme> {
  const ink = dark ? '#ece4d6' : '#32281f'
  const selection = mix(accent, 'transparent', dark ? 32 : 26)
  const caret = dark ? mix(accent, ink, 50) : accent
  return EditorView.theme(
    {
      '&': {
        height: '100%',
        overflow: 'hidden',
        backgroundColor: 'transparent',
        color: ink,
        fontSize: '12.5px'
      },
      '.cm-scroller': {
        overflow: 'auto'
      },
      '.cm-content': {
        fontFamily: '"JetBrains Mono", ui-monospace, monospace',
        caretColor: caret,
        padding: '4px 0 32px 6px'
      },
      '.cm-gutters': {
        backgroundColor: 'transparent',
        border: 'none',
        color: dark ? '#8a8174' : '#a39888',
        fontFamily: '"JetBrains Mono", ui-monospace, monospace',
        paddingRight: '10px'
      },
      '.cm-lineNumbers .cm-gutterElement': {
        paddingRight: '4px'
      },
      '.cm-activeLine': {
        backgroundColor: mix(accent, 'transparent', dark ? 10 : 7)
      },
      '.cm-activeLineGutter': {
        backgroundColor: 'transparent',
        color: caret
      },
      '.cm-selectionBackground': {
        backgroundColor: selection
      },
      '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground': {
        backgroundColor: selection
      },
      '.cm-content ::selection': {
        backgroundColor: selection
      },
      '.cm-cursor': {
        borderLeftColor: caret
      },
      '.cm-searchMatch': {
        backgroundColor: mix(accent, 'transparent', dark ? 28 : 22)
      },
      '.cm-searchMatch-selected': {
        backgroundColor: mix(accent, 'transparent', dark ? 44 : 34)
      }
    },
    { dark }
  )
}

const jsonLint = [
  linter(
    (view): Diagnostic[] => {
      const text = view.state.doc.toString()
      const at = jsonErrorAt(text)
      if (!at) return []
      const from = Math.min(at.offset, text.length)
      return [
        {
          from,
          to: Math.min(from + 1, text.length),
          severity: 'error',
          message: at.message
        }
      ]
    },
    { delay: 300 }
  ),
  lintGutter()
]

// Completion is configured by `useIntellisense`; two configurations cannot both set sources.
const BASIC_SETUP = {
  autocompletion: false,
  foldGutter: true,
  highlightActiveLineGutter: false,
  lineNumbers: true,
  searchKeymap: false
}

export function CodeEditor({
  value,
  language,
  onChange,
  active = true,
  accent = 'slate',
  onRun,
  restoreFocus = false,
  compact = false,
  readOnly = false,
  pageId: pageIdProp,
  spaceId: spaceIdProp,
  onFormat,
  onEditorView,
  syntaxLabel = true
}: {
  value: string
  language: 'javascript' | 'typescript' | 'json'
  onChange: (value: string) => void
  active?: boolean
  accent?: IconColorId
  onRun?: () => void
  restoreFocus?: boolean
  compact?: boolean
  readOnly?: boolean
  /** The page the script runs as; page names resolve from here. Defaults to the open page. */
  pageId?: string
  spaceId?: string
  /** Shown as Format in the JSON context menu. */
  onFormat?: () => void
  onEditorView?: (view: EditorView | null) => void
  /** False leaves out the syntax error in the corner, for a page that shows it elsewhere. */
  syntaxLabel?: boolean
}): React.JSX.Element {
  const { theme } = useTheme()
  const dark = theme === 'dark'
  const { selectPage, page: openPage, pagesById, spaceId: openSpaceId } = useWorkspace()
  const pageId = pageIdProp ?? openPage?.id ?? ''
  const ownPage = pageId ? pagesById[pageId] : undefined
  const spaceId = spaceIdProp ?? ownPage?.spaceId ?? openPage?.spaceId ?? openSpaceId ?? ''
  const [view, setView] = useState<EditorView | null>(null)
  const {
    extensions: intellisense,
    pool,
    from
  } = useIntellisense({
    pageId,
    spaceId,
    folderId: ownPage?.folderId ?? null,
    typescript: language === 'typescript',
    enabled: language !== 'json',
    view
  })
  const syntaxError = useMemo(() => {
    if (!syntaxLabel) return null
    if (language === 'json') {
      const at = jsonErrorAt(value)
      if (!at) return null
      const line = value.slice(0, at.offset).split('\n').length
      return `Line ${line}: ${at.message}`
    }
    try {
      transform(value, {
        transforms: language === 'typescript' ? ['typescript', 'imports'] : ['imports']
      })
      return null
    } catch (cause) {
      return cause instanceof Error ? cause.message : 'Syntax error'
    }
  }, [language, syntaxLabel, value])
  const [menu, setMenu] = useState<{ x: number; y: number; pos: number } | null>(null)
  const [rename, setRename] = useState<{ pos: number; value: string } | null>(null)
  const [findOpen, setFindOpen] = useState(false)
  const [replaceMode, setReplaceMode] = useState(false)
  const [query, setQuery] = useState('')
  const [replace, setReplace] = useState('')
  useEffect(() => {
    if (!menu) return
    const close = (): void => setMenu(null)
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [menu])

  useEffect(() => {
    if (!view || !onRun) return
    runHandlers.set(view, onRun)
    return () => {
      runHandlers.delete(view)
    }
  }, [onRun, view])

  const navigate = useCallback(
    (editor: EditorView, pos: number): void => {
      const source = editor.state.doc.toString()
      const spec = language === 'json' ? null : importSpecAt(source, pos)
      if (spec) {
        // Same rules as a run: same space first, `Space/Title` elsewhere, ambiguity is an error.
        try {
          const hit = resolvePage(spec, from, pool.pages, pool.spaces, {
            types: specTypes(source, pos),
            folders: pool.folders
          })
          if (hit) {
            void selectPage(hit.id, hit.spaceId)
            return
          }
        } catch (cause) {
          showError(errorText(cause, 'Could not open that page'))
          return
        }
      }
      const target = definitionAt(source, pos)
      if (!target) return
      editor.dispatch({
        selection: { anchor: target.from, head: target.to },
        scrollIntoView: true
      })
      editor.focus()
    },
    [from, language, pool, selectPage]
  )

  useEffect(() => {
    if (!view) return
    navHandlers.set(view, navigate)
    return () => {
      navHandlers.delete(view)
    }
  }, [navigate, view])

  // The wrapper reconfigures the editor when a prop changes identity, which drops an active
  // snippet's tab stops. Keep `onChange` and `basicSetup` stable.
  const changeRef = useRef(onChange)
  useEffect(() => {
    changeRef.current = onChange
  }, [onChange])
  const handleChange = useCallback((next: string) => changeRef.current(next), [])

  const extensions = useMemo(
    () => [
      ...(language === 'json'
        ? [json(), ...jsonLint]
        : [javascript({ typescript: language === 'typescript', jsx: false })]),
      ...intellisense,
      navClick,
      runOnce,
      runKeymap,
      search({
        top: true,
        createPanel: () => ({
          dom: document.createElement('div'),
          top: true
        })
      }),
      paperTheme(dark, ICON_ACCENT[accent]),
      intellisenseTheme(dark, ICON_ACCENT[accent]),
      syntaxHighlighting(paperHighlight(dark, ICON_ACCENT[accent]))
    ],
    [accent, dark, intellisense, language]
  )

  useEffect(() => {
    if (!active || !view) return
    view.requestMeasure()
    if (restoreFocus) view.focus()
  }, [active, restoreFocus, view])

  useEffect(() => {
    if (!active || compact) return
    const onKey = (event: KeyboardEvent): void => {
      if (!(event.metaKey || event.ctrlKey)) return
      if (event.key === 'Enter') {
        event.preventDefault()
        event.stopPropagation()
        if (!event.repeat) onRun?.()
        return
      }
      if (compact) return
      const key = event.key.toLowerCase()
      if (key === 'f' || (key === 'h' && !readOnly)) {
        event.preventDefault()
        if (view) {
          const selected = view.state.sliceDoc(
            view.state.selection.main.from,
            view.state.selection.main.to
          )
          if (selected && !selected.includes('\n')) setQuery(selected)
        }
        setFindOpen(true)
        setReplaceMode(key === 'h')
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [active, compact, onRun, readOnly, view])

  return (
    <div
      className={cn('relative min-h-0', compact ? 'min-h-[8.5rem]' : 'h-full')}
      onContextMenu={(event) => {
        if (!view || readOnly) return
        const pos = view.posAtCoords({ x: event.clientX, y: event.clientY })
        if (pos == null) return
        event.preventDefault()
        setMenu({ x: event.clientX, y: event.clientY, pos })
      }}
    >
      {compact ? null : (
        <FindBar
          view={view}
          open={findOpen}
          readOnly={readOnly}
          replaceMode={replaceMode && !readOnly}
          query={query}
          replace={replace}
          onQuery={setQuery}
          onReplace={setReplace}
          onOpenChange={setFindOpen}
          onReplaceMode={setReplaceMode}
        />
      )}
      {syntaxError && !compact ? (
        <p className="absolute bottom-2 left-2 z-10 max-w-[min(36rem,calc(100%-1rem))] rounded-sm bg-paper/90 px-2 py-1 font-mono text-[11px] text-destructive/80">
          {syntaxError}
        </p>
      ) : null}
      {menu ? (
        <div
          className="paper-float fixed z-50 min-w-40 p-1"
          style={{ left: menu.x, top: menu.y }}
          onMouseDown={(event) => event.preventDefault()}
        >
          <button
            type="button"
            className="block w-full rounded-md px-2 py-1.5 text-left text-[13px] hover:bg-accent"
            onClick={() => {
              const source = view?.state.doc.toString() ?? value
              let from = menu.pos
              let to = menu.pos
              while (from > 0 && /[\w$]/.test(source[from - 1] ?? '')) from -= 1
              while (to < source.length && /[\w$]/.test(source[to] ?? '')) to += 1
              setRename({ pos: menu.pos, value: source.slice(from, to) })
              setMenu(null)
            }}
          >
            Rename
          </button>
          <button
            type="button"
            className="block w-full rounded-md px-2 py-1.5 text-left text-[13px] hover:bg-accent"
            onClick={() => {
              if (view) navigate(view, menu.pos)
              setMenu(null)
            }}
          >
            Go to definition
          </button>
          {language === 'json' && onFormat ? (
            <button
              type="button"
              className="block w-full rounded-md px-2 py-1.5 text-left text-[13px] hover:bg-accent"
              onClick={() => {
                setMenu(null)
                onFormat()
              }}
            >
              Format
            </button>
          ) : null}
        </div>
      ) : null}
      {rename ? (
        <form
          className="paper-float absolute top-2 left-2 z-20 flex items-center gap-2 p-2"
          onSubmit={(event) => {
            event.preventDefault()
            const next = renameAt(value, rename.pos, rename.value.trim())
            if (next != null) onChange(next)
            setRename(null)
          }}
        >
          <input
            autoFocus
            value={rename.value}
            aria-label="New name"
            className="w-40 bg-transparent font-mono text-[13px] outline-none"
            onChange={(event) => setRename({ ...rename, value: event.target.value })}
            onKeyDown={(event) => {
              if (event.key === 'Escape') setRename(null)
            }}
          />
        </form>
      ) : null}
      <CodeMirror
        value={value}
        height={compact ? 'auto' : '100%'}
        className={compact ? 'min-h-[8.5rem]' : 'h-full min-h-0'}
        editable={!readOnly}
        readOnly={readOnly}
        basicSetup={BASIC_SETUP}
        extensions={extensions}
        onCreateEditor={(next) => {
          setView(next)
          onEditorView?.(next)
        }}
        onChange={handleChange}
      />
    </div>
  )
}
