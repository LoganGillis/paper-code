import type { JSONContent } from '@tiptap/core'
import { Fragment, Slice, type Mark, type Node as PMNode, type Schema } from '@tiptap/pm/model'

export const TEXT_COLORS = [
  { label: 'Ink', value: '' },
  { label: 'Rose', value: 'oklch(0.48 0.1 12)' },
  { label: 'Amber', value: 'oklch(0.5 0.08 75)' },
  { label: 'Sage', value: 'oklch(0.42 0.06 140)' },
  { label: 'Sky', value: 'oklch(0.42 0.07 230)' },
  { label: 'Lilac', value: 'oklch(0.45 0.08 310)' }
]

export const HIGHLIGHT_COLORS = [
  { label: 'None', value: '' },
  { label: 'Rose', value: 'oklch(0.93 0.035 12)' },
  { label: 'Amber', value: 'oklch(0.95 0.045 90)' },
  { label: 'Sage', value: 'oklch(0.94 0.03 140)' },
  { label: 'Sky', value: 'oklch(0.94 0.03 230)' },
  { label: 'Lilac', value: 'oklch(0.94 0.03 310)' }
]

const TEXT_COLOR_VALUES = new Set(TEXT_COLORS.map((item) => item.value).filter(Boolean))
const HIGHLIGHT_VALUES = new Set(HIGHLIGHT_COLORS.map((item) => item.value).filter(Boolean))

function colorValue(value: unknown): string {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : ''
}

/** The color when it is one of the text colors Paper offers, else null. */
export function knownTextColor(value: unknown): string | null {
  const color = colorValue(value)
  return TEXT_COLOR_VALUES.has(color) ? color : null
}

/** The color when it is one of the highlight colors Paper offers, else null. */
export function knownHighlight(value: unknown): string | null {
  const color = colorValue(value)
  return HIGHLIGHT_VALUES.has(color) ? color : null
}

export function emptyDoc(): JSONContent {
  return { type: 'doc', content: [{ type: 'paragraph' }] }
}

export function parseDoc(content: string): JSONContent {
  try {
    const parsed = JSON.parse(content) as unknown
    if (parsed && typeof parsed === 'object') return parsed as JSONContent
  } catch {
    // Treat leftover plain text as a paragraph.
  }
  return {
    type: 'doc',
    content: [{ type: 'paragraph', content: content ? [{ type: 'text', text: content }] : [] }]
  }
}

type Json = Record<string, unknown>

const CODE_LANGUAGE = /^[\w+#.-]{1,32}$/

function isJson(value: unknown): value is Json {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function withoutKey(attrs: Json, key: string): Json {
  const next: Json = {}
  for (const [name, value] of Object.entries(attrs)) if (name !== key) next[name] = value
  return next
}

function cleanMark(mark: unknown): unknown {
  if (!isJson(mark) || mark.type !== 'link' || !isJson(mark.attrs)) return mark
  return { ...mark, attrs: withoutKey(mark.attrs, 'class') }
}

/**
 * A copy of a stored doc without the attribute values that end up in `class`: a link's `class`
 * and a code block language that is not a plain word. Colors are checked when they render.
 */
export function sanitizeDoc<T>(node: T): T {
  if (Array.isArray(node)) return node.map((child) => sanitizeDoc(child)) as T
  if (!isJson(node)) return node
  const next: Json = { ...node }
  if (Array.isArray(next.marks)) next.marks = next.marks.map(cleanMark)
  if (next.type === 'codeBlock' && isJson(next.attrs)) {
    const language = next.attrs.language
    if (language != null && !(typeof language === 'string' && CODE_LANGUAGE.test(language))) {
      next.attrs = { ...next.attrs, language: null }
    }
  }
  if (Array.isArray(next.content)) next.content = next.content.map((child) => sanitizeDoc(child))
  return next as T
}

/** A copy of `node` (a run block or any block holding some) with every `blockId` cleared. */
export function withoutBlockIds<T>(node: T): T {
  if (Array.isArray(node)) return node.map((child) => withoutBlockIds(child)) as T
  if (!isJson(node)) return node
  const next: Json = { ...node }
  if (next.type === 'runnableCode' && isJson(next.attrs))
    next.attrs = { ...next.attrs, blockId: null }
  if (Array.isArray(next.content))
    next.content = next.content.map((child) => withoutBlockIds(child))
  return next as T
}

/** Why `doc` cannot be loaded with `schema` (unknown node or mark, bad shape), or null. */
export function docProblem(schema: Schema, doc: unknown): string | null {
  try {
    const node = schema.nodeFromJSON(doc)
    if (node.type !== schema.topNodeType) return `Expected a ${schema.topNodeType.name} at the top.`
    return null
  } catch (cause) {
    return cause instanceof Error && cause.message ? cause.message : 'Unreadable document.'
  }
}

/** `doc` without the nodes and marks `schema` does not know, for showing it read-only. */
export function readableDoc(schema: Schema, doc: unknown): JSONContent {
  const keep = (node: unknown): unknown => {
    if (!isJson(node) || typeof node.type !== 'string' || !schema.nodes[node.type]) return null
    const next: Json = { ...node }
    if (Array.isArray(next.marks)) {
      next.marks = next.marks.filter(
        (mark) => isJson(mark) && typeof mark.type === 'string' && Boolean(schema.marks[mark.type])
      )
    }
    if (Array.isArray(next.content)) next.content = next.content.map(keep).filter(Boolean)
    return next
  }
  const kept = keep(doc)
  return kept && !docProblem(schema, kept) ? (kept as JSONContent) : emptyDoc()
}

export type LoadedDoc = { doc: JSONContent; problem: string | null }

/** Parses stored content for the editor. With a problem, `doc` is a best-effort read-only view. */
export function loadDoc(content: string, schema: Schema): LoadedDoc {
  const doc = sanitizeDoc(parseDoc(content))
  const problem = docProblem(schema, doc)
  return problem ? { doc: readableDoc(schema, doc), problem } : { doc, problem: null }
}

function cleanMarks(marks: readonly Mark[]): readonly Mark[] {
  if (!marks.some((mark) => mark.type.name === 'link' && mark.attrs.class)) return marks
  return marks.map((mark) =>
    mark.type.name === 'link' && mark.attrs.class
      ? mark.type.create({ ...mark.attrs, class: null })
      : mark
  )
}

function cleanFragment(fragment: Fragment): Fragment {
  const children: PMNode[] = []
  fragment.forEach((child) => {
    const inner = child.isText ? child : child.copy(cleanFragment(child.content))
    children.push(inner.mark(cleanMarks(child.marks)))
  })
  return Fragment.fromArray(children)
}

/** Pasted or dropped content with link classes removed. */
export function cleanPastedSlice(slice: Slice): Slice {
  return new Slice(cleanFragment(slice.content), slice.openStart, slice.openEnd)
}
