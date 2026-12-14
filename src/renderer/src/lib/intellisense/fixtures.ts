import type { Page } from '@shared/api'
import { GUIDE_ORDERS_CSV, GUIDE_PRODUCTS_CSV } from '@shared/guide-data'
import { makePage } from '@shared/test-fixtures'
import type { PagePool } from '@/lib/page-specs'
import { buildEnv } from './env'
import { analyze, type Analysis, type Env } from './infer'
import { PageDataStore } from './page-data'

/** Test data: a Workshop space with tables, JSON, and modules, plus a second space. */
export const SETTINGS_JSON = JSON.stringify({
  name: 'Paper',
  retries: 3,
  debug: false,
  owner: { email: 'a@example.com', 'full name': 'Ada' },
  regions: ['East', 'West'],
  plans: [
    { id: 'free', seats: 1, tags: ['starter'] },
    { id: 'team', seats: 10, tags: ['shared'], trial: true }
  ]
})

export const UTILS_JS = `import orders from 'orders'
export const TAX = 0.2
export function total(row, rate = TAX) { return row.qty * (1 + rate) }
export const paid = () => orders.where('status', 'paid')
export async function later() { return 'done' }
export default { label: 'utils', version: 2 }
`

export const LEGACY_JS = `const helper = (name) => name.trim()
module.exports = { helper, limit: 5, table: $csv('products') }
`

export const SALES_CSV = `Order Date,Total Amount,total amount,,Paid?
2026-01-02,10.5,1,x,true
2026-01-03,7,2,y,false
`

export function fixturePages(): Page[] {
  const at = '2026-01-01T00:00:00.000Z'
  const page = (
    id: string,
    title: string,
    type: Page['type'],
    content: string,
    extra: Partial<Page> = {}
  ): Page => makePage({ id, title, type, content, spaceId: 's1', updatedAt: at, ...extra })
  return [
    page('orders', 'orders', 'csv', GUIDE_ORDERS_CSV),
    page('products', 'products', 'csv', GUIDE_PRODUCTS_CSV),
    page('sales', 'Q1 sales', 'csv', SALES_CSV),
    page('settings', 'settings', 'json', SETTINGS_JSON),
    page('broken', 'broken', 'json', '{ nope'),
    page('utils', 'utils', 'javascript', UTILS_JS),
    page('legacy', 'legacy', 'javascript', LEGACY_JS),
    page('notes', 'notes', 'markdown', '{}'),
    page('dup1', 'dup', 'csv', 'a\n1\n', { folderId: 'f1' }),
    page('dup2', 'dup', 'csv', 'b\n1\n', { folderId: 'f2' }),
    page('deep', 'archive', 'csv', 'year,amount\n2020,5\n', { folderId: 'f1' }),
    page('other-orders', 'orders', 'csv', 'id,amount\n1,2\n', { spaceId: 's2' }),
    page('other-rates', 'rates', 'json', '{"usd":1,"eur":0.9}', { spaceId: 's2' }),
    page('script', 'script', 'javascript', '')
  ]
}

export function fixturePool(pages = fixturePages()): PagePool {
  return {
    pages,
    spaces: [
      { id: 's1', name: 'Workshop' },
      { id: 's2', name: 'Home' }
    ],
    folders: [
      { id: 'f1', name: 'Data', parentId: null, spaceId: 's1' },
      { id: 'f2', name: 'Old', parentId: null, spaceId: 's1' }
    ]
  }
}

export type FixtureOptions = {
  pages?: Page[]
  secrets?: string[] | null
  /** Page ids whose content has not been read yet. */
  loading?: string[]
  ready?: boolean
}

/** An environment whose pages are already read, as after the editor has been open a moment. */
export function fixtureEnv(options: FixtureOptions = {}): Env {
  const pool = fixturePool(options.pages)
  const store = new PageDataStore(
    () => new Promise(() => {}),
    (task) => task()
  )
  for (const page of pool.pages) {
    if (options.loading?.includes(page.id)) continue
    store.offer(page.id, page.type, page.content, page.updatedAt)
  }
  const from = pool.pages.find((page) => page.id === 'script') ?? pool.pages[0]
  return buildEnv({
    pool,
    from,
    store,
    secrets: options.secrets === undefined ? ['API_KEY', 'DB_URL'] : options.secrets,
    ready: options.ready ?? true,
    version: 1
  })
}

/** Analyses `source` with `¶` marking the caret (removed). */
export function at(
  source: string,
  options: FixtureOptions & { typescript?: boolean } = {}
): { analysis: Analysis; pos: number; source: string } {
  const pos = source.indexOf('¶')
  const text = pos < 0 ? source : source.slice(0, pos) + source.slice(pos + 1)
  return {
    analysis: analyze(text, fixtureEnv(options), options.typescript),
    pos: pos < 0 ? text.length : pos,
    source: text
  }
}
