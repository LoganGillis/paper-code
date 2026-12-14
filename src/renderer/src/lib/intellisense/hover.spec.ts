import { describe, expect, it } from 'vitest'
import type { Info } from './complete'
import { at, type FixtureOptions } from './fixtures'
import { hoverAt } from './hover'

function hover(
  source: string,
  options: FixtureOptions & { typescript?: boolean } = {}
): Info | null {
  const { analysis, pos } = at(source, options)
  return hoverAt(analysis, pos)?.info ?? null
}

const IMPORT = `import orders from 'orders'\n`

describe('hover', () => {
  it('shows a table variable’s size and columns', () => {
    const info = hover(`${IMPORT}ord¶ers.head()`)
    expect(info?.code).toBe('orders: $Table · 12 rows × 7 columns')
    expect(info?.grid?.[5]).toEqual(['qty', 'number', '3, 2, 1, …'])
    expect(hover(`import ord¶ers from 'orders'`)?.code).toBe('orders: $Table · 12 rows × 7 columns')
  })

  it('shows derived tables, rows, and plain values', () => {
    expect(hover(`${IMPORT}const pa¶id = orders.select('qty', 'sku')`)?.code).toBe(
      'paid: $Table · 2 columns'
    )
    expect(hover(`${IMPORT}orders.where((ro¶w) => true)`)?.code).toBe('row: row')
    expect(hover(`${IMPORT}const n¶ = orders.sum('qty')`)?.code).toBe('n: number')
    expect(hover(`const d¶ = $today.addDays(1)`)?.code).toBe('d: $Date')
    expect(hover(`const s¶ = $today.format()`)?.code).toBe('s: string')
  })

  it('shows a JSON value’s shape', () => {
    const info = hover(`const sett¶ings = $json('settings')`)
    expect(info?.code).toBe('settings: object')
    expect(info?.grid?.map((row) => row[0])).toEqual([
      'name',
      'retries',
      'debug',
      'owner',
      'regions',
      'plans'
    ])
    expect(hover(`const p¶ = $json('settings').plans`)?.code).toBe('p: object[] · 2 items')
  })

  it('shows helper and method docs', () => {
    expect(hover(`$to¶day`)).toMatchObject({ code: '$today: $Date' })
    expect(hover(`$cs¶v("orders")`)?.code).toBe('$csv(name) → $Table')
    expect(hover(`${IMPORT}orders.grou¶pBy('region')`)?.code).toBe('groupBy(...cols) → $Grouped')
    expect(hover(`$today.addD¶ays(1)`)?.text).toContain('days later')
    expect(hover(`$today.isWe¶ekend`)?.code).toBe('isWeekend: boolean')
  })

  it('shows a column from a row member or a column argument', () => {
    expect(hover(`${IMPORT}orders.where((row) => row.sta¶tus)`)).toEqual({
      code: 'status: text',
      text: 'Values: "paid", "pending", "refunded"'
    })
    expect(hover(`${IMPORT}orders.sum("qt¶y")`)?.code).toBe('qty: number')
  })

  it('shows what a page name resolves to', () => {
    expect(hover(`$csv("ord¶ers")`)?.code).toBe('orders · CSV in Workshop · 12 rows × 7 columns')
    expect(hover(`import s from 'sett¶ings'`)?.code).toContain('settings · JSON in Workshop')
    const utils = hover(`import u from 'uti¶ls'`)
    expect(utils?.code).toBe('utils · JS in Workshop')
    expect(utils?.grid?.map((row) => row[0])).toContain('total')
    expect(hover(`$csv("Home/ord¶ers")`)?.code).toContain('CSV in Home')
  })

  it('says so, in the resolver’s words, when a name does not resolve', () => {
    expect(hover(`$csv("no¶pe")`)?.text).toBe('Cannot find CSV "nope"')
    expect(hover(`$csv("sett¶ings")`)?.text).toBe('"settings" is a JSON page, not CSV')
    expect(hover(`import x from 'du¶p'`)?.text).toContain('matches 2 importable pages')
    expect(hover(`import x from 'no¶pe'`)?.text).toBe('Cannot find module "nope"')
  })

  it('shows functions with their parameters', () => {
    expect(hover(`function ar¶ea(w, h) { return w * h }`)?.code).toBe('area(w, h) → number')
    expect(hover(`import { total } from 'utils'\ntot¶al()`)?.code).toBe(
      'total(row, rate = TAX) → number'
    )
  })

  it('shows nothing for unknown values, keywords, plain strings, or before pages are known', () => {
    expect(hover(`myst¶ery`)).toBeNull()
    expect(hover(`con¶st x = 1`)).toBeNull()
    expect(hover(`const s = "he¶llo"`)).toBeNull()
    expect(hover(`$csv("no¶pe")`, { ready: false })).toBeNull()
  })

  it('says a page is still being read', () => {
    expect(hover(`$csv("ord¶ers")`, { loading: ['orders'] })?.text).toBe('Reading the page…')
  })

  it('explains a bracket column and the fixed words', () => {
    expect(hover(`${IMPORT}for (const row of orders) row["sta¶tus"]`)?.code).toBe('status: text')
    expect(hover(`${IMPORT}orders.sort("qty", "de¶sc")`)?.text).toBe('Largest first.')
    expect(hover(`$today.add(1, "da¶y")`)?.code).toBe('"day"')
    expect(hover(`${IMPORT}orders.groupBy("region").agg({ qty: "med¶ian" })`)?.text).toContain(
      'Median'
    )
    expect(hover(`$today.add(1, "fort¶night")`)).toBeNull()
  })
})

describe('hover on the helper library', () => {
  it('shows a static helper’s doc and what it returns', () => {
    expect(hover(`$fmt.mo¶ney(5)`)?.code).toContain('money(n, symbol="$", decimals=2) → string')
    expect(hover(`$csv.sa¶ve("x", [])`)?.code).toContain('save(name, data) → $Table')
    expect(hover(`${IMPORT}const s¶ = orders.describe()`)?.code).toBe('s: $Table · 9 columns')
    expect(hover(`const n¶ = $json.get({ a: { b: 2 } }, "a.b")`)?.code).toBe('n: number')
  })
})
