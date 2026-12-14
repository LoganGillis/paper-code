import {
  autocompletion,
  completionStatus,
  hasNextSnippetField,
  insertCompletionText,
  nextSnippetField,
  pickedCompletion,
  snippet,
  startCompletion,
  type Completion,
  type CompletionContext,
  type CompletionResult,
  type CompletionSource
} from '@codemirror/autocomplete'
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language'
import { linter, type Diagnostic } from '@codemirror/lint'
import {
  StateEffect,
  StateField,
  type EditorState,
  type Extension,
  type TransactionSpec
} from '@codemirror/state'
import { EditorView, hoverTooltip, keymap, showTooltip, type Tooltip } from '@codemirror/view'
import {
  completionsAt,
  importEdit,
  valueSite,
  type Completions,
  type Info,
  type Item,
  type ItemKind
} from './intellisense/complete'
import { hoverAt } from './intellisense/hover'
import { Analysis, EMPTY_ENV, type Env, type Tree } from './intellisense/infer'
import { problemsIn } from './intellisense/lint'
import { signatureAt, type Signature } from './intellisense/signatures'

/** What the editor knows about the world outside the script. Change it with `updateHost`. */
export type IntellisenseHost = {
  env: Env
  typescript: boolean
  /** True when the open list was built while a page it needs was still being read. */
  stale: boolean
}

export function createHost(typescript: boolean): IntellisenseHost {
  return { env: EMPTY_ENV, typescript, stale: false }
}

/** Dispatched when `host.env` has changed, so lint and open tooltips catch up. */
export const refreshIntellisense = StateEffect.define<null>()

const setFocused = StateEffect.define<boolean>()
const hideSignature = StateEffect.define<null>()

const analyses = new WeakMap<Tree, { env: Env; analysis: Analysis }>()

/** The analysis for this version of the document, built once. */
function analysisFor(state: EditorState, host: IntellisenseHost): Analysis {
  const tree = ensureSyntaxTree(state, state.doc.length, 40) ?? syntaxTree(state)
  const known = analyses.get(tree)
  if (known && known.env === host.env) return known.analysis
  const analysis = new Analysis(state.doc.toString(), tree, host.env, host.typescript)
  analyses.set(tree, { env: host.env, analysis })
  return analysis
}

const ICONS: Record<ItemKind, string> = {
  column: 'column',
  value: 'value',
  page: 'page',
  folder: 'page',
  secret: 'secret',
  import: 'page',
  method: 'method',
  property: 'property',
  function: 'function',
  constant: 'constant',
  class: 'class',
  variable: 'variable',
  keyword: 'keyword'
}

function element(tag: string, className: string, text?: string): HTMLElement {
  const node = document.createElement(tag)
  node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

function renderInfo(info: Info): HTMLElement {
  const root = element('div', 'paper-tip')
  if (info.code) root.append(element('div', 'paper-tip-code', info.code))
  if (info.text) root.append(element('div', 'paper-tip-text', info.text))
  if (info.grid && info.grid.length > 0) {
    const grid = element('div', 'paper-tip-grid')
    for (const row of info.grid) {
      row.forEach((cell, index) => {
        grid.append(element('span', index === 0 ? 'paper-tip-name' : 'paper-tip-cell', cell))
      })
    }
    root.append(grid)
  }
  return root
}

function hasContent(info: Info): boolean {
  return Boolean(info.code || info.text || info.grid?.length)
}

/** The first sentence of a doc, so signature help stays one or two lines. */
function firstSentence(text: string): string {
  const end = text.search(/[.!?](\s|$)/)
  return end < 0 ? text : text.slice(0, end + 1)
}

function renderSignature(signature: Signature): HTMLElement {
  const root = element('div', 'paper-tip paper-signature')
  const code = element('div', 'paper-tip-code')
  const active = signature.params[signature.active]
  if (active) {
    code.append(
      signature.text.slice(0, active.from),
      element('span', 'paper-tip-active', signature.text.slice(active.from, active.to)),
      signature.text.slice(active.to)
    )
  } else {
    code.textContent = signature.text
  }
  root.append(code)
  if (signature.info) root.append(element('div', 'paper-tip-text', firstSentence(signature.info)))
  return root
}

function escapeFor(text: string, quote: string): string {
  return text.replace(/\\/g, '\\\\').split(quote).join(`\\${quote}`)
}

/** The end of the string's text from `pos`: the closing quote, or the end of the line. */
function stringEnd(
  state: EditorState,
  pos: number,
  quote: string
): { end: number; closed: boolean } {
  const line = state.doc.lineAt(pos)
  for (let index = pos - line.from; index < line.text.length; index += 1) {
    const char = line.text[index]
    if (char === '\\') index += 1
    else if (char === quote) return { end: line.from + index, closed: true }
  }
  return { end: line.to, closed: false }
}

function applyItem(
  item: Item,
  found: Completions,
  whole: boolean,
  host: IntellisenseHost
): Completion['apply'] {
  return (view, completion, from, to) => {
    const picked = pickedCompletion.of(completion)
    if (found.string) {
      const quote = found.string.quote
      const text = escapeFor(item.insert ?? item.label, quote)
      const rest = whole ? stringEnd(view.state, to, quote) : { end: to, closed: true }
      // Inside a snippet the next field comes next; otherwise the caret steps past the quote.
      const onward = !item.stay && hasNextSnippetField(view.state)
      const step = item.stay || onward ? 0 : 1
      view.dispatch({
        changes: { from, to: rest.end, insert: rest.closed || item.stay ? text : text + quote },
        selection: { anchor: from + text.length + step },
        annotations: picked,
        userEvent: 'input.complete',
        scrollIntoView: true
      })
      if (onward) {
        nextSnippetField(view)
        const head = view.state.selection.main.head
        if (valueSite(analysisFor(view.state, host), head)) startCompletion(view)
      }
    } else if (item.snippet) {
      snippet(item.snippet)(view, completion, item.replaceFrom ?? from, to)
    } else if (item.addImport) {
      const edit = importEdit(
        analysisFor(view.state, host),
        item.addImport.name,
        item.addImport.spec
      )
      const text = item.insert ?? item.label
      view.dispatch({
        changes: [
          { from: edit.from, insert: edit.insert },
          { from, to, insert: text }
        ],
        selection: { anchor: from + text.length + (edit.from <= from ? edit.insert.length : 0) },
        annotations: picked,
        userEvent: 'input.complete',
        scrollIntoView: true
      })
    } else {
      const spec: TransactionSpec = insertCompletionText(
        view.state,
        item.insert ?? item.label,
        item.replaceFrom ?? from,
        to
      )
      view.dispatch({ ...spec, annotations: picked })
    }
    if (item.again) startCompletion(view)
  }
}

function toCompletion(
  item: Item,
  found: Completions,
  whole: boolean,
  host: IntellisenseHost
): Completion {
  const info = item.info
  const completion: Completion = {
    label: item.label,
    type: ICONS[item.kind],
    ...(item.detail ? { detail: item.detail } : {}),
    ...(item.boost !== undefined ? { boost: Math.max(-99, Math.min(99, item.boost)) } : {})
  }
  if (info) {
    completion.info = async () => {
      const resolved = typeof info === 'function' ? await info() : info
      return hasContent(resolved) ? renderInfo(resolved) : null
    }
  }
  if (found.string || item.snippet || item.insert || item.addImport || item.again) {
    completion.apply = applyItem(item, found, whole, host)
  }
  return completion
}

type SignatureState = { focused: boolean; hidden: boolean; key: string; tooltip: Tooltip | null }

function signatureField(host: IntellisenseHost): StateField<SignatureState> {
  return StateField.define<SignatureState>({
    create: () => ({ focused: false, hidden: false, key: '', tooltip: null }),
    update(value, tr) {
      let { focused, hidden } = value
      let touched = tr.docChanged || Boolean(tr.selection)
      for (const effect of tr.effects) {
        if (effect.is(setFocused)) {
          focused = effect.value
          touched = true
        } else if (effect.is(hideSignature)) {
          hidden = true
          touched = true
        } else if (effect.is(refreshIntellisense)) {
          touched = true
        }
      }
      if (!touched) return value
      // Typing brings a dismissed tooltip back; moving the caret alone does not.
      if (tr.docChanged) hidden = false
      const selection = tr.state.selection.main
      if (!focused || hidden || !selection.empty || tr.state.readOnly) {
        return { focused, hidden, key: '', tooltip: null }
      }
      let signature: Signature | null = null
      try {
        signature = signatureAt(analysisFor(tr.state, host), selection.head)
      } catch {
        signature = null
      }
      if (!signature) return { focused, hidden, key: '', tooltip: null }
      const key = `${signature.at}:${signature.active}:${signature.text}`
      if (key === value.key && value.tooltip)
        return { focused, hidden, key, tooltip: value.tooltip }
      const shown = signature
      return {
        focused,
        hidden,
        key,
        tooltip: {
          pos: shown.at,
          above: true,
          create: () => ({ dom: renderSignature(shown) })
        }
      }
    },
    provide: (field) => showTooltip.from(field, (value) => value.tooltip)
  })
}

/**
 * Completions, signature help, hover, and warnings for a script editor, all driven by
 * `host.env`. The extensions are stable; `updateHost` swaps the environment under them.
 */
export function createPaperIntellisense(host: IntellisenseHost): Extension[] {
  let last: { state: EditorState; pos: number; only: boolean } | null = null
  const complete = (context: CompletionContext): CompletionResult | null => {
    if (context.state.readOnly) return null
    let found: Completions | null = null
    try {
      const analysis = analysisFor(context.state, host)
      found = completionsAt(analysis, context.pos, context.explicit)
      host.stale = analysis.waiting
    } catch {
      found = null
    }
    if (found?.items.length === 0) found = null
    last = { state: context.state, pos: context.pos, only: Boolean(found?.only) }
    if (!found) return null
    const whole = found.to !== undefined && found.to > context.pos
    const result = found
    return {
      from: result.from,
      options: result.items.map((item) => toCompletion(item, result, whole, host)),
      validFor: result.filter
    }
  }
  // The language's own sources (local names, keywords, snippets) run beside ours, except where
  // our list is the whole answer. `override` takes a fixed list, so they are reached by slot.
  const other =
    (slot: number): CompletionSource =>
    (context) => {
      if (last?.state === context.state && last.pos === context.pos && last.only) return null
      const sources = context.state.languageDataAt<CompletionSource>('autocomplete', context.pos)
      return sources[slot]?.(context) ?? null
    }

  const signatures = signatureField(host)
  const held = new WeakMap<EditorView, boolean>()

  return [
    autocompletion({
      activateOnTyping: true,
      icons: true,
      closeOnBlur: true,
      override: [complete, other(0), other(1), other(2)]
    }),
    signatures,
    EditorView.focusChangeEffect.of((_state, focusing) => setFocused.of(focusing)),
    keymap.of([
      {
        key: 'Escape',
        run: (view) => {
          if (!view.state.field(signatures).tooltip) return false
          view.dispatch({ effects: hideSignature.of(null) })
          return true
        }
      }
    ]),
    hoverTooltip(
      (view, pos) => {
        let found: ReturnType<typeof hoverAt> = null
        try {
          const analysis = analysisFor(view.state, host)
          // A warning's own tooltip already says what is wrong there.
          const warned = problemsIn(analysis).some((item) => item.from <= pos && pos <= item.to)
          found = warned ? null : hoverAt(analysis, pos)
        } catch {
          found = null
        }
        if (!found || !hasContent(found.info)) return null
        const info = found.info
        return {
          pos: found.from,
          end: found.to,
          above: true,
          create: () => ({ dom: renderInfo(info) })
        }
      },
      { hideOnChange: true, hoverTime: 350 }
    ),
    linter(
      (view): Diagnostic[] => {
        try {
          const all = problemsIn(analysisFor(view.state, host))
          // What the caret is still in is not a mistake yet.
          const head = view.hasFocus ? view.state.selection.main.head : -1
          const shown = all.filter((problem) => head < problem.from || head > problem.to)
          held.set(view, shown.length < all.length)
          return shown.map((problem) => ({
            from: problem.from,
            to: problem.to,
            severity: 'warning',
            message: problem.message
          }))
        } catch {
          return []
        }
      },
      {
        delay: 400,
        needsRefresh: (update) =>
          (update.selectionSet && held.get(update.view) === true) ||
          (update.focusChanged && held.get(update.view) === true) ||
          update.transactions.some((tr) =>
            tr.effects.some((effect) => effect.is(refreshIntellisense))
          )
      }
    )
  ]
}

/** Gives an editor a new environment: re-lint, and rebuild a list that was waiting on a page. */
export function updateHost(
  host: IntellisenseHost,
  env: Env,
  typescript: boolean,
  view: EditorView | null
): void {
  host.env = env
  host.typescript = typescript
  if (!view) return
  view.dispatch({ effects: refreshIntellisense.of(null) })
  if (host.stale && completionStatus(view.state) === 'active') startCompletion(view)
  host.stale = false
}
