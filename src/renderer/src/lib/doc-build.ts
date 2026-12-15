// Typed builders for Markdown page docs (the JSON the editor stores). Use them to write Guide
// pages, seed content and test docs without hand-typing node shapes. Every builder returns plain
// JSON; `doc(...)` is what goes in a page's `content` after `JSON.stringify`.
//
// Nesting rules (the schema enforces them; `docProblem` reports a doc that breaks them):
// - Block content: paragraph, heading, lists, to-do list, blockquote, callout, toggle, table,
//   code, runnable code, image, columns, block math, contents, divider, CSV/chart/run-page embeds.
// - List and to-do items start with a paragraph, then any blocks (nested lists included).
// - Toggle summary is plain text with marks (no links to pages, no breaks); its body is blocks.
// - Table cells hold paragraphs only (inline content and breaks). The first row is the header.
// - Columns hold 2–4 columns; each column holds blocks. Do not nest columns.
// - Inline content: text (with marks), hard breaks, page links, inline math, inline dates.

import type { CalloutKind, ImageAlign } from '@shared/markdown-attrs'

export type DocMark =
  | { type: 'bold' | 'italic' | 'strike' | 'underline' | 'code' | 'subscript' | 'superscript' }
  | { type: 'link'; attrs: { href: string; title?: string | null } }
  | { type: 'textColor' | 'highlightColor'; attrs: { color: string } }

export type InlineNode =
  | { type: 'text'; text: string; marks?: DocMark[] }
  | { type: 'hardBreak' }
  | { type: 'pageLink'; attrs: { pageId: string } }
  | { type: 'inlineMath'; attrs: { latex: string } }
  | { type: 'inlineDate'; attrs: { date: string } }

export type BlockNode = {
  type: string
  attrs?: Record<string, unknown>
  content?: Array<BlockNode | InlineNode>
}

export type Inline = InlineNode | string
export type DocJson = { type: 'doc'; content: BlockNode[] }

const inline = (parts: Inline[]): InlineNode[] =>
  parts
    .map((part) => (typeof part === 'string' ? { type: 'text' as const, text: part } : part))
    .filter((part) => part.type !== 'text' || part.text !== '')

const withContent = <T extends BlockNode>(node: T, content: Array<BlockNode | InlineNode>): T =>
  content.length ? { ...node, content } : node

// Marks

/** `text` with marks; nested calls add marks. */
export function marked(text: Inline, ...marks: DocMark[]): InlineNode {
  const node = typeof text === 'string' ? { type: 'text' as const, text } : text
  if (node.type !== 'text') return node
  return { ...node, marks: [...(node.marks ?? []), ...marks] }
}

export const bold = (text: Inline): InlineNode => marked(text, { type: 'bold' })
export const italic = (text: Inline): InlineNode => marked(text, { type: 'italic' })
export const strike = (text: Inline): InlineNode => marked(text, { type: 'strike' })
export const underline = (text: Inline): InlineNode => marked(text, { type: 'underline' })
export const code = (text: string): InlineNode => marked(text, { type: 'code' })
export const sub = (text: Inline): InlineNode => marked(text, { type: 'subscript' })
export const sup = (text: Inline): InlineNode => marked(text, { type: 'superscript' })
export const link = (text: Inline, href: string, title: string | null = null): InlineNode =>
  marked(text, { type: 'link', attrs: { href, title } })
/** Use a value from `TEXT_COLORS` / `HIGHLIGHT_COLORS` (`lib/markdown-doc.ts`); others render plain. */
export const textColor = (text: Inline, color: string): InlineNode =>
  marked(text, { type: 'textColor', attrs: { color } })
export const highlight = (text: Inline, color: string): InlineNode =>
  marked(text, { type: 'highlightColor', attrs: { color } })

// Inline nodes

export const hardBreak = (): InlineNode => ({ type: 'hardBreak' })
export const pageLink = (pageId: string): InlineNode => ({ type: 'pageLink', attrs: { pageId } })
export const inlineMath = (latex: string): InlineNode => ({ type: 'inlineMath', attrs: { latex } })
/** `date` is `YYYY-MM-DD`. */
export const inlineDate = (date: string): InlineNode => ({ type: 'inlineDate', attrs: { date } })

// Blocks

export const doc = (...content: BlockNode[]): DocJson => ({
  type: 'doc',
  content: content.length ? content : [paragraph()]
})

export const paragraph = (...parts: Inline[]): BlockNode =>
  withContent({ type: 'paragraph' }, inline(parts))

export const heading = (level: 1 | 2 | 3, ...parts: Inline[]): BlockNode =>
  withContent({ type: 'heading', attrs: { level } }, inline(parts))

export const divider = (): BlockNode => ({ type: 'horizontalRule' })

export const quote = (...content: BlockNode[]): BlockNode => ({
  type: 'blockquote',
  content: content.length ? content : [paragraph()]
})

/** A list item: a string or inline parts become its first paragraph; blocks follow. */
type ItemInput = string | BlockNode[] | { text: Inline[]; children?: BlockNode[] }

function itemContent(input: ItemInput): BlockNode[] {
  if (typeof input === 'string') return [paragraph(input)]
  if (Array.isArray(input)) return input[0]?.type === 'paragraph' ? input : [paragraph(), ...input]
  return [paragraph(...input.text), ...(input.children ?? [])]
}

export const bulletList = (...items: ItemInput[]): BlockNode => ({
  type: 'bulletList',
  content: items.map((item) => ({ type: 'listItem', content: itemContent(item) }))
})

export const orderedList = (start: number, ...items: ItemInput[]): BlockNode => ({
  type: 'orderedList',
  attrs: { start },
  content: items.map((item) => ({ type: 'listItem', content: itemContent(item) }))
})

export type TodoInput = { checked?: boolean; text: Inline[] | string; children?: BlockNode[] }

export const todo = (
  text: Inline[] | string,
  checked = false,
  children: BlockNode[] = []
): TodoInput => ({ text, checked, children })

export const taskList = (...items: TodoInput[]): BlockNode => ({
  type: 'taskList',
  content: items.map((item) => ({
    type: 'taskItem',
    attrs: { checked: item.checked === true },
    content: [
      typeof item.text === 'string' ? paragraph(item.text) : paragraph(...item.text),
      ...(item.children ?? [])
    ]
  }))
})

export const toggle = (
  summary: Inline[] | string,
  content: BlockNode[],
  options: { level?: 1 | 2 | 3 | null; open?: boolean } = {}
): BlockNode => ({
  type: 'details',
  attrs: { open: options.open === true, level: options.level ?? null },
  content: [
    withContent(
      { type: 'detailsSummary' },
      inline(typeof summary === 'string' ? [summary] : summary).filter(
        (node) => node.type === 'text'
      )
    ),
    { type: 'detailsContent', content: content.length ? content : [paragraph()] }
  ]
})

export const callout = (kind: CalloutKind, ...content: BlockNode[]): BlockNode => ({
  type: 'callout',
  attrs: { kind },
  content: content.length ? content : [paragraph()]
})

type Cell = Inline[] | string
type Align = 'left' | 'center' | 'right' | null

/** A table; the first row is the header. `align` is per column, `widths` in pixels. */
export function table(
  rows: Cell[][],
  options: { align?: Align[]; widths?: Array<number | null>; headerColumn?: boolean } = {}
): BlockNode {
  const columns = Math.max(1, ...rows.map((row) => row.length))
  return {
    type: 'table',
    content: rows.map((row, r) => ({
      type: 'tableRow',
      content: Array.from({ length: columns }, (_, c) => {
        const value = row[c] ?? ''
        const header = r === 0 || (c === 0 && options.headerColumn === true)
        const width = options.widths?.[c]
        return {
          type: header ? 'tableHeader' : 'tableCell',
          attrs: {
            colspan: 1,
            rowspan: 1,
            colwidth: width ? [width] : null,
            align: options.align?.[c] ?? null
          },
          content: [typeof value === 'string' ? paragraph(value) : paragraph(...value)]
        }
      })
    }))
  }
}

/** A highlighted code block; `language` is a picker id such as `typescript`, or null. */
export const codeBlock = (language: string | null, source: string): BlockNode =>
  withContent(
    { type: 'codeBlock', attrs: { language } },
    source ? [{ type: 'text', text: source }] : []
  )

/** A runnable script block. Leave `blockId` null; the editor gives it one when it is needed. */
export const runnableCode = (
  source: string,
  language: 'javascript' | 'typescript' = 'javascript',
  blockId: string | null = null
): BlockNode =>
  withContent(
    { type: 'runnableCode', attrs: { language, blockId } },
    source ? [{ type: 'text', text: source }] : []
  )

export const csvEmbed = (pageId: string): BlockNode => ({ type: 'csvEmbed', attrs: { pageId } })

export const chartEmbed = (
  pageId: string,
  chart: { kind?: string; x?: string; y?: string } = {}
): BlockNode => ({
  type: 'chartEmbed',
  attrs: { pageId, kind: chart.kind ?? 'bar', x: chart.x ?? '', y: chart.y ?? '' }
})

export const scriptRun = (pageId: string): BlockNode => ({ type: 'scriptRun', attrs: { pageId } })

/** `src` must be a `data:image/(png|jpeg|webp|gif);base64,…` URL; anything else shows no image. */
export const image = (
  src: string,
  options: { alt?: string; caption?: string; width?: number | null; align?: ImageAlign } = {}
): BlockNode => ({
  type: 'image',
  attrs: {
    src,
    alt: options.alt ?? '',
    caption: options.caption ?? '',
    width: options.width ?? null,
    align: options.align ?? 'center'
  }
})

export const columns = (...cols: BlockNode[][]): BlockNode => ({
  type: 'columns',
  content: cols.map((content) => ({
    type: 'column',
    content: content.length ? content : [paragraph()]
  }))
})

export const blockMath = (latex: string): BlockNode => ({ type: 'blockMath', attrs: { latex } })

export const tableOfContents = (): BlockNode => ({ type: 'tableOfContents' })

/** A paragraph holding just a link to another page (what a sub-page block leaves behind). */
export const pageLinkBlock = (pageId: string): BlockNode => paragraph(pageLink(pageId))

export const stringifyDoc = (value: DocJson): string => JSON.stringify(value)
