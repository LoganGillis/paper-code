import type { PageType } from './api'
import { clipboardToCsv, looksLikeCsv, parseClipboardGrid, serializeCsv } from './csv'
import { jsonErrorAt } from './json-text'
import { MAX_PAGE_FILE_BYTES, tooLargeReason } from './file-limits'
import { markdownToDoc } from './markdown-transfer'
import { PAGE_TYPES } from './page-types'

export type ImportKind = 'csv' | 'tsv' | 'json' | 'markdown' | 'text' | 'javascript' | 'typescript'

const KINDS: Record<string, ImportKind> = {
  csv: 'csv',
  tsv: 'tsv',
  json: 'json',
  md: 'markdown',
  markdown: 'markdown',
  txt: 'text',
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  ts: 'typescript'
}

/** The file extensions Paper imports as pages, without dots. */
export const IMPORT_EXTENSIONS = Object.keys(KINDS)

const TITLE_MAX = 120

function extensionOf(name: string): string {
  const match = /\.([A-Za-z0-9]+)$/.exec(name.trim())
  return match ? match[1].toLowerCase() : ''
}

/** What a file of this name is read as, or null when Paper does not import it. */
export function importKind(name: string): ImportKind | null {
  return KINDS[extensionOf(name)] ?? null
}

/** Why a file of this name is not imported. */
export function unsupportedReason(name: string): string {
  const extension = extensionOf(name)
  const kind = extension ? `.${extension} files` : 'files without an extension'
  return `Paper does not import ${kind}.`
}

export type ImportedPage = {
  title: string
  type: PageType
  content: string
  /** True for text from a .json file, which still goes through the JSON preview rules. */
  json?: boolean
}

export type ImportPlan = { ok: true; page: ImportedPage } | { ok: false; reason: string }

/** The page title a file name gives: the name without its extension, at most 120 characters. */
export function importTitle(name: string, type: PageType): string {
  const base = name
    .replace(/^.*[\\/]/, '')
    .replace(/\.[A-Za-z0-9]+$/, '')
    .trim()
  return base.slice(0, TITLE_MAX).trim() || PAGE_TYPES[type].defaultTitle
}

/** Plain text as a document: blank lines split paragraphs, and each line break is kept. */
export function textToDoc(text: string): string {
  const blocks = text
    .replace(/\r\n?/g, '\n')
    .split(/\n[ \t]*\n/)
    .map((block) => block.replace(/^\n+|\n+$/g, ''))
    .filter((block) => block.trim())
  const content = blocks.map((block) => ({
    type: 'paragraph',
    content: block
      .split('\n')
      .flatMap((line, index) => [
        ...(index > 0 ? [{ type: 'hardBreak' }] : []),
        ...(line ? [{ type: 'text', text: line }] : [])
      ])
  }))
  return JSON.stringify({
    type: 'doc',
    content: content.length ? content : [{ type: 'paragraph' }]
  })
}

/** Tab-separated text as CSV page text. Cells keep their spaces; blank lines are dropped. */
export function tsvToCsv(text: string): string {
  const rows = text.includes('\t')
    ? parseClipboardGrid(text)
    : text.split(/\r\n?|\n/).map((line) => [line])
  const kept = rows.filter((row) => row.some((cell) => cell.length > 0))
  return kept.length > 0 ? `${serializeCsv(kept)}\n` : ''
}

/**
 * The page a file becomes, or why it is skipped. `size` is the file's size in bytes when the
 * caller knows it before reading (a dropped file); `text` may then be empty for a refused file.
 */
export function planImport(file: { name: string; text: string; size?: number }): ImportPlan {
  const kind = importKind(file.name)
  if (!kind) return { ok: false, reason: unsupportedReason(file.name) }
  const size = file.size ?? file.text.length
  if (size > MAX_PAGE_FILE_BYTES) return { ok: false, reason: tooLargeReason(size) }
  const text = file.text.charCodeAt(0) === 0xfeff ? file.text.slice(1) : file.text
  if (text.includes('\u0000')) return { ok: false, reason: 'Not a text file.' }
  const page = (type: PageType, content: string, json?: boolean): ImportPlan => ({
    ok: true,
    page: { title: importTitle(file.name, type), type, content, ...(json ? { json } : {}) }
  })
  switch (kind) {
    case 'csv':
      return page('csv', text)
    case 'tsv':
      return page('csv', tsvToCsv(text))
    case 'json':
      return page('json', text, true)
    case 'markdown':
      return page('markdown', markdownToDoc(text))
    case 'text':
      return looksLikeCsv(text) ? page('csv', text) : page('markdown', textToDoc(text))
    case 'javascript':
      return page('javascript', text)
    case 'typescript':
      return page('typescript', text)
  }
}

export type SkippedFile = { name: string; reason: string }

/** One line saying what an import did: "Imported 3 pages. Skipped 1 file." */
export function importSummary(imported: number, skipped: number): string {
  const pages = imported === 1 ? '1 page' : `${imported} pages`
  const files = skipped === 1 ? '1 file' : `${skipped} files`
  if (imported === 0 && skipped === 0) return 'Nothing to import.'
  if (imported === 0) return `Nothing imported. Skipped ${files}.`
  return skipped === 0 ? `Imported ${pages}.` : `Imported ${pages}. Skipped ${files}.`
}

const MARKDOWN_HINT = /^(#{1,6}\s|[-*+]\s|\d+[.)]\s|>\s|```|\|.+\|\s*$|- \[[ xX]\]\s)/m

function clipboardTitle(text: string): string {
  const line = text.split(/\r?\n/).find((item) => item.trim()) ?? ''
  const plain = line
    .replace(/^#{1,6}\s+|^[-*+>]\s+|^\d+[.)]\s+/, '')
    .replace(/[*_`[\]]/g, '')
    .trim()
  if (!plain) return PAGE_TYPES.markdown.defaultTitle
  return plain.length > 60 ? `${plain.slice(0, 60).trimEnd()}…` : plain
}

/**
 * The page clipboard text becomes: JSON when it parses, a table when it looks like one, else a
 * Markdown page (Markdown syntax read as such, plain text kept line for line). Null when empty.
 */
export function planClipboardPage(raw: string): ImportedPage | null {
  const text = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw
  if (!text.trim()) return null
  const trimmed = text.trim()
  if (/^[[{]/.test(trimmed) && !jsonErrorAt(trimmed)) {
    return { title: PAGE_TYPES.json.defaultTitle, type: 'json', content: text, json: true }
  }
  if (looksLikeCsv(text)) {
    return { title: PAGE_TYPES.csv.defaultTitle, type: 'csv', content: clipboardToCsv(text) }
  }
  const content = MARKDOWN_HINT.test(text) ? markdownToDoc(text) : textToDoc(text)
  return { title: clipboardTitle(text), type: 'markdown', content }
}
