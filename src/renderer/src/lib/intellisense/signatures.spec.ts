import { describe, expect, it } from 'vitest'
import { at } from './fixtures'
import { signatureAt, type Signature } from './signatures'

function sig(source: string, typescript = false): Signature | null {
  const { analysis, pos } = at(source, { typescript })
  return signatureAt(analysis, pos)
}

/** The signature with the active parameter in «…». */
function shown(source: string, typescript = false): string | null {
  const found = sig(source, typescript)
  if (!found) return null
  const param = found.params[found.active]
  if (!param) return found.text
  return `${found.text.slice(0, param.from)}«${found.text.slice(param.from, param.to)}»${found.text.slice(param.to)}`
}

const IMPORT = `import orders from 'orders'\n`

describe('signature help', () => {
  it('shows $ helpers', () => {
    expect(shown(`$csv(¶)`)).toBe('$csv(«name») → $Table')
    expect(shown(`$secret("¶")`)).toBe('$secret(«name») → string')
    expect(shown(`require(¶)`)).toBe('require(«name») → module')
    expect(sig(`$csv(¶)`)?.info).toContain('CSV')
  })

  it('shows table and date methods and follows the caret across arguments', () => {
    expect(shown(`${IMPORT}orders.where(¶)`)).toBe('where(«col | match | test», value?) → $Table')
    expect(shown(`${IMPORT}orders.where("status", ¶)`)).toBe(
      'where(col | match | test, «value?») → $Table'
    )
    expect(shown(`${IMPORT}orders.leftJoin(orders, "¶")`)).toBe('leftJoin(other, «on») → $Table')
    expect(shown(`$today.add(1, ¶)`)).toBe('add(n, «unit») → $Date')
    expect(shown(`$today.addDays(1).format(¶)`)).toBe('format(«pattern?») → string')
    expect(shown(`${IMPORT}orders.groupBy('region').agg(¶)`)).toBe('agg(«spec») → $Table')
  })

  it('keeps the last parameter active for rest arguments and none past the end', () => {
    expect(shown(`${IMPORT}orders.select("a", "b", ¶)`)).toBe('select(«...cols») → $Table')
    expect(shown(`${IMPORT}orders.head(1, ¶)`)).toBe('head(n=5) → $Table')
    expect(shown(`function f(a, ...rest) {}\nf(1, 2, 3¶)`)).toBe('f(a, «...rest») → undefined')
  })

  it('shows functions defined in the file and imported from a page', () => {
    expect(shown(`function area(w, h = 2) { return w * h }\narea(1, ¶)`)).toBe(
      'area(w, «h = 2») → number'
    )
    expect(shown(`const greet = (name) => 'hi ' + name\ngreet(¶)`)).toBe('greet(«name») → string')
    expect(shown(`import { total } from 'utils'\ntotal(row, ¶)`)).toBe(
      'total(row, «rate = TAX») → number'
    )
    expect(shown(`import * as u from 'utils'\nu.total(¶)`)).toBe(
      'total(«row», rate = TAX) → number'
    )
    expect(shown(`function f(n: number, s?: string): string { return '' }\nf(¶)`, true)).toBe(
      'f(«n: number», s?: string) → string'
    )
  })

  it('uses the innermost call and ignores commas nested deeper', () => {
    expect(shown(`${IMPORT}orders.where("status", $date(¶))`)).toBe('$date(«…args») → $Date')
    expect(shown(`${IMPORT}orders.where([1, 2], ¶)`)).toBe(
      'where(col | match | test, «value?») → $Table'
    )
    expect(shown(`${IMPORT}orders.where({ a: 1, b: 2 }, ¶)`)).toBe(
      'where(col | match | test, «value?») → $Table'
    )
  })

  it('shows nothing outside the parentheses, in a callback body, or for an unknown call', () => {
    expect(sig(`$csv¶("orders")`)).toBeNull()
    expect(sig(`$csv("orders")¶`)).toBeNull()
    expect(sig(`${IMPORT}orders.where((row) => row.qty > ¶)`)).toBeNull()
    expect(sig(`${IMPORT}orders.where((row) => { return ¶ })`)).toBeNull()
    expect(sig(`mystery(¶)`)).toBeNull()
    expect(sig(`function f() {}\nf(¶)`)).toBeNull()
  })

  it('works before the call is closed', () => {
    expect(shown(`${IMPORT}orders.sort("qty", ¶`)).toBe('sort(col, «dir?») → $Table')
  })
})

describe('signature help for the helper library', () => {
  it('shows static helpers and new table methods', () => {
    expect(shown(`$csv.save("x", ¶)`)).toBe('save(name, «data») → $Table')
    expect(shown(`$json.get(¶)`)).toBe('get(«value», path, fallback?) → value')
    expect(shown(`$fmt.money(1, ¶)`)).toBe('money(n, «symbol="$"», decimals=2) → string')
    expect(shown(`$date.parse("x", ¶)`)).toBe('parse(text, «format?») → $Date')
    expect(shown(`${IMPORT}orders.pivot("region", ¶)`)).toBe(
      'pivot(rows, «cols», values, how="sum") → $Table'
    )
  })
})
