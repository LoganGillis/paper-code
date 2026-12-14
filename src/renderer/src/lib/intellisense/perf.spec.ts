import { describe, expect, it } from 'vitest'
import { completionsAt } from './complete'
import { fixtureEnv } from './fixtures'
import { hoverAt } from './hover'
import { analyze } from './infer'
import { problemsIn } from './lint'
import { csvData } from './page-data'
import { signatureAt } from './signatures'

/** A long script in the shape people write: loads, chains, loops, helpers. */
function longScript(lines: number): string {
  const out = [
    `import orders from 'orders'`,
    `import products from 'products'`,
    `const settings = $json('settings')`
  ]
  for (let index = 0; out.length < lines; index += 1) {
    out.push(
      `function step${index}(table, min = ${index}) {`,
      `  const kept = table.where((row) => row.qty > min && row.status === 'paid')`,
      `  const joined = kept.leftJoin(products, 'sku').assign({ total: (row) => row.qty * row.unit_price })`,
      `  const byRegion = joined.groupBy('region').agg({ total: 'sum', qty: 'mean', n: 'count' })`,
      `  for (const row of byRegion) console.log(row.region, row.total.toFixed(2), settings.name)`,
      `  return byRegion.sort('total', 'desc').head(${(index % 5) + 1})`,
      `}`,
      `const out${index} = step${index}(orders).rename({ total: 'sum${index}' })`,
      `const day${index} = $today.addDays(${index}).startOf('week').format('YYYY-MM-DD')`,
      `// ${index}`
    )
  }
  return out.join('\n')
}

function time(work: () => void): number {
  const start = performance.now()
  work()
  return performance.now() - start
}

describe('speed', () => {
  it('stays quick on a 2,000-line script', () => {
    const source = `${longScript(2000)}\nout5.where('`
    const env = fixtureEnv()
    // Warm the parser and the JIT the way an open editor already is.
    analyze(longScript(200), env)

    let analysis = analyze(source, env)
    const parse = time(() => {
      analysis = analyze(source, env)
    })
    const complete = time(() => {
      expect(completionsAt(analysis, source.length, false)?.items.length).toBeGreaterThan(3)
    })
    const member = source.indexOf('row.total.toFixed') + 4
    const again = time(() => {
      completionsAt(analysis, member, true)
      signatureAt(analysis, source.length)
      hoverAt(analysis, source.lastIndexOf('byRegion.sort') + 2)
    })
    const lint = time(() => {
      expect(
        problemsIn(analysis)
          .map((p) => p.message)
          .slice(0, 3)
      ).toEqual([])
    })
    console.info(
      `2,000 lines: parse ${parse.toFixed(1)}ms, first completion ${complete.toFixed(1)}ms, ` +
        `member + signature + hover ${again.toFixed(1)}ms, lint ${lint.toFixed(1)}ms`
    )
    // Loose bounds: this guards against something quadratic, not a slow CI machine.
    expect(parse + complete).toBeLessThan(400)
    expect(again).toBeLessThan(200)
    expect(lint).toBeLessThan(1500)
  })

  it('reads a large CSV page within its budget', () => {
    const rows = Array.from(
      { length: 20_000 },
      (_, index) =>
        `${index},2026-01-${String((index % 28) + 1).padStart(2, '0')},name ${index},${index % 7}`
    )
    const content = `id,date,name,bucket\n${rows.join('\n')}`
    let data = csvData(content)
    const took = time(() => {
      data = csvData(content)
    })
    console.info(`20,000-row CSV (${(content.length / 1e6).toFixed(2)} MB): ${took.toFixed(1)}ms`)
    expect(data.table.columns.map((column) => column.name)).toEqual([
      'id',
      'date',
      'name',
      'bucket'
    ])
    expect(took).toBeLessThan(1500)
  })
})
