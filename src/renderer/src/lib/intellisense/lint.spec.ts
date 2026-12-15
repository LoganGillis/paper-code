import { describe, expect, it } from 'vitest'
import { at, type FixtureOptions } from './fixtures'
import { problemsIn } from './lint'

function problems(
  source: string,
  options: FixtureOptions & { typescript?: boolean } = {}
): string[] {
  const { analysis, source: text } = at(source, options)
  return problemsIn(analysis).map(
    (problem) => `${text.slice(problem.from, problem.to)} → ${problem.message}`
  )
}

const IMPORT = `import orders from 'orders'\nimport products from 'products'\n`

describe('page names', () => {
  it('flags a name that does not resolve, in the resolver’s words', () => {
    expect(problems(`$csv("nope")`)).toEqual([`"nope" → Cannot find CSV "nope"`])
    expect(problems(`import x from 'nope'`)).toEqual([`'nope' → Cannot find module "nope"`])
    expect(problems(`const x = require("nope")`)).toEqual([`"nope" → Cannot find module "nope"`])
    expect(problems(`$json("orders")`)).toEqual([`"orders" → "orders" is a CSV page, not JSON`])
    expect(problems(`import n from 'notes'`)).toEqual([
      `'notes' → "notes" is a MD page, not importable`
    ])
  })

  it('flags an ambiguous name with the paths to use', () => {
    const [found] = problems(`$csv("dup")`)
    expect(found).toContain('matches 2 CSV pages')
    expect(found).toContain('"Workshop/Data/dup"')
  })

  it('accepts every way of naming a page', () => {
    const source = `import a from 'orders'
import b from 'Workshop/orders'
import c from 'Home/orders'
import d from './orders.csv'
const e = $csv('Workshop/Data/dup')
const f = $json('settings.json')
const g = require('utils')`
    expect(problems(source)).toEqual([])
  })

  it('waits for the page list, and ignores empty or unfinished strings', () => {
    expect(problems(`$csv("nope")`, { ready: false })).toEqual([])
    expect(problems(`$csv("")`)).toEqual([])
    expect(problems(`$csv("nop`)).toEqual([])
    expect(problems(`$csv(name)`)).toEqual([])
    expect(problems('$csv(`nope`)')).toEqual([])
  })
})

describe('columns', () => {
  it('flags a column the table does not have, with the nearest name', () => {
    expect(problems(`${IMPORT}orders.sum("qyt")`)).toEqual([
      `"qyt" → No column "qyt" in orders. Did you mean "qty"?`
    ])
    expect(problems(`${IMPORT}orders.where("Status", "paid")`)).toEqual([
      `"Status" → No column "Status" in orders. Did you mean "status"?`
    ])
    expect(problems(`${IMPORT}orders.sort("zzzzzz")`)).toEqual([
      `"zzzzzz" → No column "zzzzzz" in orders.`
    ])
  })

  it('checks every place a column is named', () => {
    const bad = (call: string): number => problems(`${IMPORT}orders.${call}`).length
    expect(bad(`select("qty", "nope")`)).toBe(1)
    expect(bad(`drop("nope")`)).toBe(1)
    expect(bad(`sort(["qty", "nope"])`)).toBe(1)
    expect(bad(`groupBy("nope")`)).toBe(1)
    expect(bad(`unique("nope")`)).toBe(1)
    expect(bad(`dropNull("nope")`)).toBe(1)
    expect(bad(`rename({ nope: "x" })`)).toBe(1)
    expect(bad(`rename({ "nope": "x" })`)).toBe(1)
    expect(bad(`where({ nope: 1 })`)).toBe(1)
    expect(bad(`groupBy("region").sum("nope")`)).toBe(1)
    expect(bad(`groupBy("region").agg({ nope: "sum" })`)).toBe(1)
    expect(bad(`leftJoin(products, "nope")`)).toBe(2)
    expect(bad(`leftJoin(products, "qty")`)).toBe(1)
    expect(bad(`leftJoin(products, { left: "nope", right: "sku" })`)).toBe(1)
    expect(bad(`leftJoin(products, { left: "sku", right: "nope" })`)).toBe(1)
    expect(bad(`where((row) => row.nope > 1)`)).toBe(1)
    expect(bad(`where((row) => row["nope"])`)).toBe(1)
  })

  it('follows the chain: a column is judged against the table at that point', () => {
    expect(problems(`${IMPORT}orders.select("qty").sum("region")`)).toEqual([
      `"region" → No column "region".`
    ])
    expect(problems(`${IMPORT}orders.rename({ qty: "n" }).sum("n")`)).toEqual([])
    expect(problems(`${IMPORT}orders.rename({ qty: "n" }).sum("qty")`)).toHaveLength(1)
    expect(problems(`${IMPORT}orders.assign({ total: (r) => r.qty }).sort("total")`)).toEqual([])
    expect(problems(`${IMPORT}orders.leftJoin(products, "sku").sum("unit_price")`)).toEqual([])
    expect(problems(`${IMPORT}orders.groupBy("region").count().sort("count")`)).toEqual([])
    expect(problems(`${IMPORT}orders.groupBy("region").count().sort("qty")`)).toHaveLength(1)
    expect(
      problems(`${IMPORT}orders.leftJoin(products, "sku").where((row) => row.category === "Home")`)
    ).toEqual([])
  })

  it('accepts columns a method creates', () => {
    expect(problems(`${IMPORT}orders.fill("brand_new", 0)`)).toEqual([])
    expect(problems(`${IMPORT}orders.assign({ brand_new: 1 })`)).toEqual([])
    expect(problems(`${IMPORT}orders.groupBy("region").agg({ n: "count" })`)).toEqual([])
    expect(problems(`${IMPORT}orders.groupBy("region").agg({ n: (rows) => rows.length })`)).toEqual(
      []
    )
  })

  it('stays quiet whenever the columns are not certain', () => {
    expect(problems(`const t = $csv(name)\nt.sum("x")`)).toEqual([])
    expect(problems(`function f(t) { return t.sum("x") }`)).toEqual([])
    expect(problems(`${IMPORT}orders.select(...cols).sum("x")`)).toEqual([])
    expect(problems(`${IMPORT}orders.rename(map).sum("x")`)).toEqual([])
    expect(problems(`${IMPORT}orders.concat(other).sum("x")`)).toEqual([])
    expect(problems(`${IMPORT}orders.assign({ ...more }).sum("x")`)).toEqual([])
    expect(problems(`${IMPORT}orders.fill("x", 1).sum("x")`)).toEqual([])
    expect(
      problems(`import orders from 'orders'\norders.sum("x")`, { loading: ['orders'] })
    ).toEqual([])
    expect(problems(`const t = $csv("nope")\nt.sum("x")`)).toHaveLength(1)
  })

  it('does not mistake methods, assignments, or added properties for missing columns', () => {
    expect(problems(`${IMPORT}orders.where((row) => row.hasOwnProperty("qty"))`)).toEqual([])
    expect(problems(`${IMPORT}orders.where((row) => row.toString())`)).toEqual([])
    expect(problems(`${IMPORT}for (const row of orders) { row.total = row.qty * 2 }`)).toEqual([])
    expect(
      problems(
        `${IMPORT}for (const row of orders) { row.total = 1 }\norders.where((row) => row.total > 1)`
      )
    ).toEqual([])
    expect(problems(`${IMPORT}for (const row of orders) { row.n++ }`)).toEqual([])
    expect(problems(`${IMPORT}orders.columns.length; orders.rows.length; orders.nope`)).toEqual([])
    expect(problems(`const s = $json('settings')\ns.nope`)).toEqual([])
  })
})

describe('secrets and units', () => {
  it('flags a secret the space does not have', () => {
    expect(problems(`$secret("API_KEY")`)).toEqual([])
    expect(problems(`$secret("API_KY")`)).toEqual([
      `"API_KY" → No secret named "API_KY" in this space. Did you mean "API_KEY"?`
    ])
    expect(problems(`$secrets.NOPE`)).toEqual([`NOPE → No secret named "NOPE" in this space.`])
    expect(problems(`$secrets.DB_URL + $secrets["API_KEY"]`)).toEqual([])
    expect(problems(`$secrets.toString()`)).toEqual([])
  })

  it('says nothing about secrets until their names are known', () => {
    expect(problems(`$secret("NOPE")`, { secrets: null })).toEqual([])
    expect(problems(`$secrets.NOPE`, { secrets: null })).toEqual([])
  })

  it('flags a unit $Date does not know', () => {
    expect(problems(`$today.add(1, "dya")`)).toEqual([
      `"dya" → Unknown unit: dya. Did you mean "day"?`
    ])
    expect(problems(`$today.startOf("fortnight")`)).toEqual([
      `"fortnight" → Unknown unit: fortnight.`
    ])
    expect(
      problems(`$today.add(1, "days"); $today.endOf("Month"); $now.diff($today, "isoWeek")`)
    ).toEqual([])
    expect(problems(`thing.add(1, "dya")`)).toEqual([])
  })
})

describe('in general', () => {
  it('finds nothing wrong with the seeded examples’ idioms', () => {
    const source = `import orders from 'orders'
import products from 'products'
const paid = orders.where('status', 'paid')
const joined = paid.leftJoin(products, 'sku').assign({ total: (row) => row.qty * row.unit_price })
const byRegion = joined.groupBy('region').agg({ total: 'sum', qty: 'sum' }).sort('total', 'desc')
console.log(byRegion)
console.log($today.format('dddd, MMMM D'), $startOfMonth.diff($today, 'days'))
for (const row of joined) console.log(row.customer, row.product, row.total)
export default byRegion`
    expect(problems(source)).toEqual([])
  })

  it('works in TypeScript', () => {
    const source = `import orders from 'orders'\nconst t = orders as any\nconst n: number = orders.sum("qyt")`
    expect(problems(source, { typescript: true })).toHaveLength(1)
  })

  it('never throws on broken code', () => {
    for (const source of ['$csv(', 'orders.where(', 'import x from', '$today.add(1, "', '}}}{{{']) {
      expect(() => problems(source), source).not.toThrow()
    }
  })

  it('leaves an empty string alone', () => {
    expect(
      problems(`${IMPORT}orders.groupBy("")\norders.where("", 1)\n$secret("")\n$today.add(1, "")`)
    ).toEqual([])
  })
})

describe('helper library warnings', () => {
  it('flags a missing column in new table methods and nothing it cannot be sure of', () => {
    expect(problems(`${IMPORT}orders.top("qtyy")`)).toEqual([
      '"qtyy" → No column "qtyy" in orders. Did you mean "qty"?'
    ])
    expect(problems(`${IMPORT}orders.pivot("region", "status", "qty").sort("East")`)).toEqual([])
    expect(problems(`${IMPORT}orders.rank("qty", "desc", "place").sort("place")`)).toEqual([])
    expect(problems(`${IMPORT}orders.melt("region").where("value", 1)`)).toEqual([])
    expect(
      problems(`${IMPORT}orders.lookup(products, "sku", "category").sort("category")`)
    ).toEqual([])
    expect(problems(`$json.get({ a: 1 }, "a.b")`)).toEqual([])
    expect(problems(`$fmt.number(1)`)).toEqual([])
  })
})
