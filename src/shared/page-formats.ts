import type { PageType } from './api'
import { csvToJson, jsonToCsv, markdownTable } from './convert'
import { parseCsv, serializeCsv } from './csv'
import { jsonErrorAt } from './json-text'
import { docToMarkdown } from './markdown-transfer'
import { PAGE_TYPES } from './page-types'

export const PAGE_FORMAT_IDS = [
  'markdown',
  'text',
  'csv',
  'tsv',
  'json',
  'json-min',
  'markdown-table',
  'source'
] as const

export type PageFormatId = (typeof PAGE_FORMAT_IDS)[number]

export type PageFormat = {
  id: PageFormatId
  /** How it reads after "Copy as" or "Export as". */
  label: string
  /** The extension of a file in this format, with its dot. */
  extension: string
}

export type FormatOptions = {
  /** Label for an inline page link or an embedded page. */
  pageTitle?: (pageId: string) => string | undefined
  /** False leaves list bullets and numbers out of plain text, for counting words. */
  listMarkers?: boolean
}

const MARKDOWN: PageFormat = { id: 'markdown', label: 'Markdown', extension: '.md' }
const TEXT: PageFormat = { id: 'text', label: 'Plain text', extension: '.txt' }
const CSV: PageFormat = { id: 'csv', label: 'CSV', extension: '.csv' }
const TSV: PageFormat = { id: 'tsv', label: 'TSV', extension: '.tsv' }
const JSON_PRETTY: PageFormat = { id: 'json', label: 'JSON', extension: '.json' }
const JSON_MIN: PageFormat = { id: 'json-min', label: 'Minified JSON', extension: '.json' }
const TABLE: PageFormat = { id: 'markdown-table', label: 'Markdown table', extension: '.md' }

const FORMATS: Record<PageType, PageFormat[]> = {
  markdown: [MARKDOWN, TEXT],
  csv: [CSV, TSV, JSON_PRETTY, TABLE],
  json: [JSON_PRETTY, JSON_MIN, CSV],
  javascript: [{ id: 'source', label: 'JavaScript', extension: PAGE_TYPES.javascript.extension }],
  typescript: [{ id: 'source', label: 'TypeScript', extension: PAGE_TYPES.typescript.extension }]
}

/** The formats a page of this type can be copied or exported as. Its own format comes first. */
export function pageFormats(type: PageType): PageFormat[] {
  return FORMATS[type] ?? []
}

/** The format a page is stored and exported in by default. */
export function nativeFormat(type: PageType): PageFormat {
  return pageFormats(type)[0]
}

type DocNode = {
  type?: string
  attrs?: Record<string, unknown>
  content?: DocNode[]
  text?: string
}

const kids = (node: DocNode): DocNode[] => (Array.isArray(node.content) ? node.content : [])

function inlineText(nodes: DocNode[], options: FormatOptions): string {
  let out = ''
  for (const node of nodes) {
    if (node.type === 'text') out += node.text ?? ''
    else if (node.type === 'hardBreak') out += '\n'
    else if (node.type === 'pageLink') out += embedTitle(node, options)
    else out += inlineText(kids(node), options)
  }
  return out
}

function embedTitle(node: DocNode, options: FormatOptions): string {
  const id = typeof node.attrs?.pageId === 'string' ? node.attrs.pageId : ''
  return options.pageTitle?.(id) || 'Untitled'
}

const CONTAINERS = new Set([
  'doc',
  'blockquote',
  'listItem',
  'taskItem',
  'tableCell',
  'tableHeader'
])
const EMBEDS = new Set(['csvEmbed', 'chartEmbed', 'scriptRun'])

function listLines(node: DocNode, options: FormatOptions): string[] {
  const start = Number(node.attrs?.start)
  const first = Number.isInteger(start) ? start : 1
  const out: string[] = []
  kids(node).forEach((item, index) => {
    const bullet = node.type === 'orderedList' ? `${first + index}. ` : '- '
    const mark = options.listMarkers === false ? '' : bullet
    const lines = blockLines(kids(item), options, false)
    const pad = ' '.repeat(mark.length)
    out.push(`${mark}${lines[0] ?? ''}`.trimEnd())
    for (const line of lines.slice(1)) out.push(line ? `${pad}${line}` : '')
  })
  return out
}

/** Lines for a run of blocks. `spaced` puts a blank line between them, as between paragraphs. */
function blockLines(blocks: DocNode[], options: FormatOptions, spaced: boolean): string[] {
  const out: string[] = []
  for (const node of blocks) {
    let lines: string[]
    const type = node.type ?? ''
    if (type === 'bulletList' || type === 'orderedList' || type === 'taskList') {
      lines = listLines(node, options)
    } else if (type === 'table') {
      lines = kids(node).map((row) =>
        kids(row)
          .map((cell) => blockLines(kids(cell), options, false).join(' '))
          .join('\t')
      )
    } else if (CONTAINERS.has(type)) {
      lines = blockLines(kids(node), options, spaced)
    } else if (type === 'horizontalRule') {
      lines = ['---']
    } else if (EMBEDS.has(type)) {
      lines = [embedTitle(node, options)]
    } else {
      // Paragraphs, headings, code: their text. An empty one is only spacing.
      const text = inlineText(kids(node), options)
      lines = text ? text.split('\n') : []
    }
    if (lines.length === 0) continue
    if (spaced && out.length > 0) out.push('')
    out.push(...lines)
  }
  return out
}

/** The words of a Markdown page with no markup: what you would read aloud. */
export function docToPlainText(content: string, options: FormatOptions = {}): string {
  let doc: DocNode
  try {
    doc = JSON.parse(content) as DocNode
  } catch {
    return content
  }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return content
  return blockLines(kids(doc), options, true).join('\n')
}

/**
 * Lays out valid JSON text again without reading its values, so long numbers and repeated keys
 * come out exactly as written. `indent` of null packs it onto one line.
 */
export function reprintJson(text: string, indent: number | null): string {
  let out = ''
  let depth = 0
  const pretty = indent !== null
  const newline = (): string => (pretty ? `\n${' '.repeat(depth * (indent ?? 0))}` : '')
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (char === '"') {
      let end = index + 1
      while (end < text.length && text[end] !== '"') end += text[end] === '\\' ? 2 : 1
      out += text.slice(index, end + 1)
      index = end
    } else if (char === '{' || char === '[') {
      let next = index + 1
      while (next < text.length && /\s/.test(text[next])) next += 1
      const close = char === '{' ? '}' : ']'
      if (text[next] === close) {
        out += char + close
        index = next
      } else {
        depth += 1
        out += char + newline()
      }
    } else if (char === '}' || char === ']') {
      depth = Math.max(0, depth - 1)
      out += newline() + char
    } else if (char === ',') {
      out += char + newline()
    } else if (char === ':') {
      out += pretty ? ': ' : ':'
    } else if (!/\s/.test(char)) {
      out += char
    }
  }
  return out
}

function validJson(content: string): string {
  const source = content.charCodeAt(0) === 0xfeff ? content.slice(1) : content
  if (!source.trim()) throw new Error('This page is empty, so there is no JSON to copy.')
  const problem = jsonErrorAt(source)
  if (problem) throw new Error(`This page is not valid JSON: ${problem.message}`)
  return source
}

function tsvCell(cell: string): string {
  return /["\t\n\r]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell
}

/**
 * The text of a page in one of its {@link pageFormats}. Throws with a readable message when the
 * page cannot be written that way (JSON that does not parse, a single value asked for as a table).
 */
export function pageAs(
  type: PageType,
  content: string,
  format: PageFormatId,
  options: FormatOptions = {}
): string {
  if (!pageFormats(type).some((item) => item.id === format)) {
    throw new Error(`A ${PAGE_TYPES[type].label} page cannot be written as ${format}.`)
  }
  if (type === 'markdown') {
    return format === 'text' ? docToPlainText(content, options) : docToMarkdown(content, options)
  }
  if (type === 'csv') {
    const grid = parseCsv(content)
    if (format === 'tsv') return grid.map((row) => row.map(tsvCell).join('\t')).join('\n')
    if (format === 'json') return JSON.stringify(csvToJson(content), null, 2)
    if (format === 'markdown-table') return markdownTable(grid)
    return serializeCsv(grid)
  }
  if (type === 'json') {
    const source = validJson(content)
    if (format === 'csv') return jsonToCsv(JSON.parse(source) as unknown).replace(/\n$/, '')
    return reprintJson(source, format === 'json-min' ? null : 2)
  }
  return content
}

/** What a page's own file holds: the stored text, or real Markdown for a Markdown page. */
export function pageFileBody(type: PageType, content: string, options: FormatOptions = {}): string {
  return type === 'markdown' ? docToMarkdown(content, options) : content
}
