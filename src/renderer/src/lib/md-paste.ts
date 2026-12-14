import type { JSONContent } from '@tiptap/core'
import { markdownToDoc } from '@shared/markdown-transfer'

const MAX_TABLE_CELLS = 5000

/** Splits tab-separated text (a spreadsheet range) into rows, honouring quoted cells. */
export function parseTsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  const source = text.replace(/\r\n?/g, '\n').replace(/\n$/, '')
  for (let k = 0; k < source.length; k += 1) {
    const ch = source[k]
    if (quoted) {
      if (ch === '"' && source[k + 1] === '"') {
        cell += '"'
        k += 1
      } else if (ch === '"') quoted = false
      else cell += ch
    } else if (ch === '"' && cell === '') quoted = true
    else if (ch === '\t') {
      row.push(cell)
      cell = ''
    } else if (ch === '\n') {
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += ch
  }
  row.push(cell)
  rows.push(row)
  return rows
}

/** A grid when `text` is a spreadsheet range: 2+ columns, 2+ rows, and the same width each row. */
export function tsvGrid(text: string): string[][] | null {
  if (!text.includes('\t')) return null
  const rows = parseTsv(text)
  if (rows.length < 2) return null
  const width = rows[0].length
  if (width < 2 || rows.some((row) => row.length !== width)) return null
  if (rows.length * width > MAX_TABLE_CELLS) return null
  return rows
}

const cellParagraph = (text: string): JSONContent => {
  const lines = text.split('\n')
  const content: JSONContent[] = []
  lines.forEach((line, k) => {
    if (k > 0) content.push({ type: 'hardBreak' })
    if (line) content.push({ type: 'text', text: line })
  })
  return content.length ? { type: 'paragraph', content } : { type: 'paragraph' }
}

/** A table node from grid rows; the first row is the header. */
export function tableFromGrid(rows: string[][]): JSONContent {
  return {
    type: 'table',
    content: rows.map((row, r) => ({
      type: 'tableRow',
      content: row.map((cell) => ({
        type: r === 0 ? 'tableHeader' : 'tableCell',
        content: [cellParagraph(cell.trim())]
      }))
    }))
  }
}

const MARKDOWN_BLOCK =
  /^(?: {0,3}(?:#{1,6} |[-*+] (?:\[[ xX]\] )?|\d{1,9}[.)] |> |```|~~~|\$\$|<details|:::paper-)|\|.*\|\s*$)/m

/**
 * Plain text that is clearly Markdown (headings, lists, fences, quotes, tables), read into
 * blocks. Anything else, a single line, or a run of prose returns null and pastes as text.
 */
export function markdownBlocks(text: string): JSONContent[] | null {
  const source = text.replace(/\r\n?/g, '\n').trim()
  if (!source.includes('\n') || !MARKDOWN_BLOCK.test(source)) return null
  const doc = JSON.parse(markdownToDoc(source)) as JSONContent
  const content = doc.content ?? []
  if (content.length === 0) return null
  if (content.length === 1 && content[0].type === 'paragraph') return null
  return content
}
