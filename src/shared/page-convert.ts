import type { PageType } from './api'
import { csvToJson, jsonToCsv, markdownTable } from './convert'
import { parseCsv } from './csv'
import { markdownToDoc } from './markdown-transfer'
import { PAGE_TYPES } from './page-types'

const TARGETS: Record<PageType, readonly PageType[]> = {
  csv: ['json', 'markdown'],
  json: ['csv', 'markdown'],
  javascript: ['typescript'],
  typescript: ['javascript'],
  markdown: []
}

/** The page types a page of this type can be copied as. */
export function conversionTargets(type: PageType): readonly PageType[] {
  return TARGETS[type] ?? []
}

function parseJson(content: string): unknown {
  try {
    return JSON.parse(content) as unknown
  } catch {
    throw new Error('This page is not valid JSON, so it cannot be converted.')
  }
}

/**
 * The content of a copy of a page as another type. Throws with a readable message when this
 * content cannot be converted. TypeScript to JavaScript needs a compiler, so main does that one.
 */
export function convertPageContent(from: PageType, to: PageType, content: string): string {
  if (!conversionTargets(from).includes(to)) {
    throw new Error(`A ${PAGE_TYPES[from].label} page cannot become ${PAGE_TYPES[to].label}.`)
  }
  if (from === 'csv' && to === 'json') return `${JSON.stringify(csvToJson(content), null, 2)}\n`
  if (from === 'json' && to === 'csv') return jsonToCsv(parseJson(content))
  if (from === 'csv' && to === 'markdown') return markdownToDoc(markdownTable(parseCsv(content)))
  if (from === 'json' && to === 'markdown') {
    const text = JSON.stringify(parseJson(content), null, 2)
    return markdownToDoc(`\`\`\`json\n${text}\n\`\`\``)
  }
  return content
}
