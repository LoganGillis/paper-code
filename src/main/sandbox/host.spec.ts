import prelude from 'virtual:sandbox-prelude'
import { describe, expect, it } from 'vitest'
import { makePage } from '../../shared/test-fixtures'
import type { Page } from '../../shared/api'
import {
  MAX_LOGS,
  MAX_OBJECT_BREADTH,
  MAX_OUTPUT_CHARS,
  MAX_RESULT_TEXT,
  MAX_SAVES,
  MAX_SAVE_CHARS,
  MAX_TABLE_ROWS,
  MAX_TEXT,
  OUTPUT_TRUNCATED
} from '../../shared/run-limits'
import { runInSandbox } from './host'

const spaces = [{ id: 'ws', name: 'Workshop' }]
const folders = [{ id: 'reports', name: 'Reports', parentId: null, spaceId: 'ws' }]
const script = makePage({ id: 'script', title: 'script', spaceId: 'ws', type: 'javascript' })
const pages: Page[] = [
  makePage({ id: 'j1', title: 'Data', spaceId: 'ws', type: 'json', content: '{"at":"root"}' }),
  makePage({
    id: 'j2',
    title: 'Data',
    spaceId: 'ws',
    type: 'json',
    folderId: 'reports',
    content: '{"at":"reports"}'
  }),
  makePage({ id: 'c1', title: 'Data', spaceId: 'ws', type: 'csv', content: 'n\n1\n2\n' }),
  makePage({
    id: 'm1',
    title: 'math',
    spaceId: 'ws',
    type: 'typescript',
    content:
      'export const twice = (n: number): number => n * 2\nexport const rows = $csv("Workshop//Data").length'
  }),
  makePage({ id: 'b1', title: 'broken', spaceId: 'ws', type: 'javascript', content: 'let = =' })
]

function run(source: string, timeout?: number): ReturnType<typeof runInSandbox> {
  return runInSandbox(
    {
      language: 'javascript',
      source,
      context: { page: script, pages, spaces, folders, secrets: { API_KEY: 'sk-live-12345' } }
    },
    prelude,
    timeout
  )
}

describe('sandbox page resolution', () => {
  it('$csv ignores same-titled JSON pages', async () => {
    expect((await run('$csv("Data").length')).result).toBe('2')
  })

  it('$json prefers the one same-folder match; require still reports a mixed-type tie', async () => {
    expect((await run('$json("Data").at')).result).toBe('root')
    expect((await run('require("Data")')).error).toBe(
      '"Data" matches 3 importable pages. Use the full path: "Workshop//Data.json", "Workshop/Reports/Data.json", "Workshop//Data.csv"'
    )
  })

  it('require picks a page by extension when a CSV and a JSON page share a title', async () => {
    expect((await run('require("Data.json").at')).result).toBe('root')
    expect((await run('require("Workshop//Data.csv").length')).result).toBe('2')
    expect((await run('require("Workshop/Reports/Data.json").at')).result).toBe('reports')
  })

  it('$json uses the strict parser and names the page', async () => {
    const extra = [
      makePage({ id: 'bad', title: 'Loose', spaceId: 'ws', type: 'json', content: '{a: 1}' }),
      makePage({ id: 'empty', title: 'Blank', spaceId: 'ws', type: 'json', content: '  ' })
    ]
    const go = (source: string): ReturnType<typeof runInSandbox> =>
      runInSandbox(
        {
          language: 'javascript',
          source,
          context: { page: script, pages: [...pages, ...extra], spaces, folders }
        },
        prelude
      )
    const loose = (await go('$json("Loose")')).error ?? ''
    expect(loose).toMatch(/^"Loose" is not valid JSON: Expected .+ \(line 1, column 2\)$/)
    expect((await go('require("Blank")')).error).toBe('"Blank" is empty')
    expect(loose + (await go('$json("Blank")')).error).not.toMatch(/Clipboard/)
  })

  it('$json, $csv, and require accept Space/Folder/Title', async () => {
    expect((await run('$json("Workshop/Reports/Data").at')).result).toBe('reports')
    expect((await run('$json("Workshop//Data").at')).result).toBe('root')
    expect((await run('require("Workshop/Reports/Data").at')).result).toBe('reports')
    expect((await run('$csv("Workshop//Data").length')).result).toBe('2')
  })

  it('imports TypeScript modules', async () => {
    const out = await run('import { twice, rows } from "math"\nconsole.log(twice(rows))')
    expect(out.error).toBeUndefined()
    expect(out.logs[0].message).toBe('4')
  })
})

describe('sandbox output', () => {
  it('formats logs, tables, objects, and async results', async () => {
    const out = await run(
      'console.log({ a: 1, list: [1, "two"], f() { return 1 } });\nconsole.log($csv("Workshop//Data"));\n({ done: true, when: new Date(0) })'
    )
    expect(out.logs[0]).toMatchObject({
      message: "{ a: 1, list: [ 1, 'two' ], f: [Function: f] }",
      kind: 'object',
      object: { a: 1, list: [1, 'two'], f: '[Function]' }
    })
    expect(out.logs[1]).toMatchObject({ kind: 'table', table: [['n'], ['1'], ['2']] })
    expect(out.resultObject).toEqual({ done: true, when: '1970-01-01T00:00:00.000Z' })
  })

  it('waits for promises and timers', async () => {
    const out = await run(
      'new Promise((resolve) => setTimeout(() => { console.log("tick"); resolve(7) }, 10))'
    )
    expect(out.logs.map((log) => log.message)).toEqual(['tick'])
    expect(out.result).toBe('7')
  })

  it('masks secret values in logs, results, and errors', async () => {
    const out = await run(
      'console.log("key", $secret("API_KEY")); console.log({ k: $secrets.API_KEY }); throw new Error("bad " + $secret("API_KEY"))'
    )
    expect(JSON.stringify(out)).not.toContain('sk-live-12345')
    expect(out.logs[0].message).toBe('key $secret(API_KEY)')
    expect(out.error).toBe('bad $secret(API_KEY)')
  })

  it('returns $secrets as its names, and await does not probe it for a secret', async () => {
    expect((await run('$secrets')).resultObject).toEqual(['API_KEY'])
    const awaited = await run('(async () => $secrets)()')
    expect(awaited.error).toBeUndefined()
    expect(awaited.resultObject).toEqual(['API_KEY'])
    expect((await run('JSON.stringify($secrets)')).result).toBe('["API_KEY"]')
    expect((await run('String($secrets)')).result).toBe('$secrets { API_KEY }')
    expect(JSON.stringify(await run('$secrets'))).not.toContain('sk-live-12345')
  })

  it('times out sync loops and stuck async work', async () => {
    expect((await run('while (true) {}', 200)).error).toBe('Timed out after 200ms')
    expect((await run('new Promise(() => {})', 200)).error).toBe('Timed out after 200ms')
    expect((await run('setInterval(() => { while (true) {} }, 1); 1', 300)).result).toBe('1')
  })
})

describe('sandbox isolation', () => {
  const escapes = [
    'console.log.constructor.constructor("return process")()',
    '$csv.constructor.constructor("return process")()',
    '$Table.constructor.constructor("return process")()',
    'setTimeout.constructor.constructor("return process")()',
    'this.constructor.constructor("return process")()',
    '$secrets.constructor',
    '$date.constructor.constructor("return process")()',
    'require.constructor.constructor("return typeof process")()',
    'globalThis.constructor.constructor("return process")()',
    '(() => { try { $json("nope") } catch (e) { return e.constructor.constructor("return process")() } })()',
    '(() => { try { require("nope") } catch (e) { return e.constructor.constructor("return process")() } })()'
  ]

  for (const source of escapes) {
    it(`cannot reach the host from ${source.slice(0, 50)}`, async () => {
      const out = await run(source)
      expect(out.result ?? '').not.toMatch(/process \{|pid|versions/)
      if (out.error) expect(out.error).toMatch(/'process' is not defined|No secret named/)
    })
  }

  it('blocks the console.log constructor escape', async () => {
    const out = await run('console.log.constructor.constructor("return process")()')
    expect(out.error).toBe("'process' is not defined")
  })

  it('wraps host-side errors in sandbox errors', async () => {
    const out = await run(
      '(() => { try { require("broken") } catch (e) { return [e instanceof Error, e.message.length > 0].join() } })()'
    )
    expect(out.result).toBe('true,true')
  })

  it('has no Node globals', async () => {
    const out = await run(
      '[typeof process, typeof $csv("Workshop//Data"), typeof Buffer, typeof globalThis.global, typeof __paperBridge].join(",")'
    )
    expect(out.result).toBe('undefined,object,undefined,undefined,undefined')
  })

  it('does not hand host functions to a thenable result', async () => {
    const out = await run(
      '({ then(resolve) { resolve(typeof resolve.constructor("return process")()) } })'
    )
    expect(out.error).toMatch(/'process' is not defined/)
  })

  it('locks Error.prepareStackTrace', async () => {
    const out = await run('Error.prepareStackTrace = () => 1')
    expect(out.error).toMatch(/read-only/)
    expect((await run('String(Error.prepareStackTrace)')).result).toBe('undefined')
  })
})

function runWith(
  source: string,
  options: { secrets?: Record<string, string>; pages?: Page[]; timeout?: number } = {}
): ReturnType<typeof runInSandbox> {
  return runInSandbox(
    {
      language: 'javascript',
      source,
      context: {
        page: script,
        pages: options.pages ?? pages,
        spaces,
        folders,
        secrets: options.secrets ?? {}
      }
    },
    prelude,
    options.timeout
  )
}

const escapedHost = /process \{|pid|ESCAPED|pwned|imported\?!/

describe('sandbox escapes from the audit', () => {
  it('dynamic import rejects with a sandbox error (B1)', async () => {
    for (const load of [
      'eval("import(\'node:fs\')")',
      'Function("return import(\'node:fs\')")()'
    ]) {
      const out = await run(`(async () => {
        try { await ${load}; return 'imported?!' }
        catch (e) { return e.constructor.constructor('return typeof process')() + ' ' + e.message }
      })()`)
      expect(out.error).toBeUndefined()
      expect(out.result).toBe("undefined could not load module 'node:fs'")
    }
  })

  it('cannot reach child_process through a dynamic import error (B1)', async () => {
    const out = await run(`(async () => {
      let e; try { await Function("return import('x')")() } catch (x) { e = x }
      const proc = e.constructor.constructor('return process')()
      return proc.getBuiltinModule('child_process').execSync('echo pwned').toString()
    })()`)
    expect(out.error).toBe("'process' is not defined")
  })

  it('reading .stack never throws a host error (B2)', async () => {
    const setups = [
      "e.name = Symbol('n')",
      "Object.defineProperty(e, 'message', { value: Symbol('m') })",
      "Object.defineProperty(e, 'name', { get() { return { toString: null, valueOf: null } } })",
      "Object.defineProperty(e, 'name', { get() { throw 1 } })"
    ]
    for (const setup of setups) {
      const out = await run(`(() => {
        const e = new Error('x'); ${setup}
        try { e.stack; return 'no throw' }
        catch (h) { return h.constructor.constructor('return typeof process')() }
      })()`)
      expect(out.result).toBe('no throw')
    }
  })

  it('a stack overflow while reading .stack or calling a helper stays inside (B2)', async () => {
    const probes = [
      'let err; try { err = new Error("x") } catch { return } try { err.stack } catch (h) { found = h }',
      'try { console.log("x") } catch (h) { found = h }'
    ]
    for (const probe of probes) {
      const out = await run(`(() => {
        let found = null
        function rec() { try { rec() } catch (x) {} if (found) return; ${probe} }
        rec()
        if (!found) return 'none'
        return 'ESCAPED ' + found.constructor.constructor('return typeof process')()
      })()`)
      expect(JSON.stringify(out)).not.toMatch(escapedHost)
      expect(out.result ?? out.error).toMatch(/^none$|^ESCAPED undefined$|stack|interrupted/)
    }
    expect((await run('1 + 1')).result).toBe('2')
  })

  it('has no WebAssembly, no host require, and a strict prelude', async () => {
    expect((await run('typeof WebAssembly')).result).toBe('undefined')
    const caller = await run(`
      let call
      const grab = Function('set', 'return function () { let f = arguments.callee.caller; while (f && f.name !== "call") f = f.caller; set(f); return this }')((f) => { call = f })
      Object.prototype.toJSON = grab; console.log(''); delete Object.prototype.toJSON
      call({ op: 'done', result: { logs: 42, result: ['x'] } })`)
    expect(caller.error).toBe('not a function')
  })

  it('a native stack overflow fails the run, and the next run still works', async () => {
    const out = await run('function f(n) { return f(n + 1) + 1 } f(0)')
    expect(out.error).toMatch(/stack overflow|Maximum call stack size exceeded/)
    expect((await run('[1, 2].map((n) => n * 2).join()')).result).toBe('2,4')
  })

  it('runs out of memory without taking the host down', async () => {
    expect((await run("'x'.repeat(300e6).length")).error).toBe('out of memory')
    expect((await run('2 * 21')).result).toBe('42')
  })
})

describe('sandbox output limits (B4)', () => {
  it('keeps the first 2000 log lines, adds one note, and stops sending', async () => {
    const out = await run('for (let i = 0; i < 5000; i++) console.log(i); "done"')
    expect(out.logs).toHaveLength(MAX_LOGS + 1)
    expect(out.logs[MAX_LOGS - 1].message).toBe(String(MAX_LOGS - 1))
    expect(out.logs[MAX_LOGS]).toEqual({ level: 'warn', message: OUTPUT_TRUNCATED })
    expect(out.result).toBe('done')
  })

  it('returns the lines it has when an endless log loop times out', async () => {
    const out = await run('let i = 0; while (true) console.log(i++)', 300)
    expect(out.error).toBe('Timed out after 300ms')
    expect(out.logs.length).toBeGreaterThan(0)
    expect(out.logs.length).toBeLessThanOrEqual(MAX_LOGS + 1)
  })

  it('caps the characters across lines and per line', async () => {
    const out = await run(
      "const s = 'y'.repeat(30000); for (let i = 0; i < 500; i++) console.log(s)"
    )
    expect(out.logs[0].message.length).toBeLessThanOrEqual(MAX_TEXT)
    expect(out.logs[0].message).toMatch(/… 20\d+ more characters$/)
    expect(out.logs.at(-1)?.message).toBe(OUTPUT_TRUNCATED)
    const total = out.logs.reduce((sum, log) => sum + log.message.length, 0)
    expect(total).toBeLessThanOrEqual(MAX_OUTPUT_CHARS)
  })

  it('caps a huge result, table, and object', async () => {
    const text = await run("'x'.repeat(5e6)")
    expect(text.result?.length).toBeLessThanOrEqual(MAX_RESULT_TEXT)
    expect(text.result).toMatch(/… 4\d{6} more characters$/)

    const table = await run(
      '$Table.fromRows(Array.from({ length: 5000 }, (_, i) => ({ n: i, s: "v" + i })))'
    )
    expect(table.resultTable).toHaveLength(MAX_TABLE_ROWS + 2)
    expect(table.resultTable?.at(-1)).toEqual([`… ${5000 - MAX_TABLE_ROWS} more rows`])

    const object = await run('const o = {}; for (let i = 0; i < 50000; i++) o["k" + i] = { i }; o')
    const keys = Object.keys(object.resultObject as object)
    expect(keys.length).toBeLessThanOrEqual(MAX_OBJECT_BREADTH)
    expect((object.resultObject as Record<string, unknown>)['…']).toMatch(/more keys$/)
    expect(object.result!.length).toBeLessThanOrEqual(MAX_RESULT_TEXT)
  })

  it('logs a big array quickly, like Node, showing the first 100 items', async () => {
    const out = await run('console.log(Array.from({ length: 1e6 }, (_, i) => i)); 1')
    expect(out.logs[0].message).toMatch(/\.\.\. 999900 more items/)
    expect((out.logs[0].object as unknown[]).length).toBeLessThanOrEqual(MAX_OBJECT_BREADTH)
  })
})

describe('sandbox secrets with escapes (B7)', () => {
  const secrets = {
    PEM: '-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG9w0BAQEFAASC\n-----END PRIVATE KEY-----',
    WIN: 'C:\\Users\\svc\\token-abc123',
    QUOTED: `it's "quoted" pass`,
    TAB: 'tab\tsecret999'
  }
  const cases = [
    "console.log({ key: $secret('PEM') })",
    "console.log([$secret('WIN')])",
    "console.log(JSON.stringify({ pass: $secret('QUOTED') }))",
    "console.log({ pass: $secret('QUOTED') })",
    "console.info({ t: $secret('TAB') })",
    "({ key: $secret('PEM') })",
    "throw new Error('config: ' + JSON.stringify({ k: $secret('WIN') }))",
    "console.log(new Map([[$secret('PEM'), 1]]))",
    "console.log({ j: JSON.stringify($secret('WIN')) })"
  ]

  for (const source of cases) {
    it(`masks ${source.slice(0, 45)}`, async () => {
      const out = JSON.stringify(await runWith(source, { secrets }))
      for (const value of Object.values(secrets)) {
        for (const piece of value.split(/[\n\t\\'"]/).filter((part) => part.length >= 6)) {
          expect(out).not.toContain(piece)
        }
      }
      expect(out).toContain('$secret(')
    })
  }

  it('masks a secret that straddles the message limit', async () => {
    const out = await runWith(
      `console.log('x'.repeat(${MAX_TEXT - 10}) + $secret('WIN') + 'y'.repeat(50000))`,
      { secrets }
    )
    expect(out.logs[0].message).not.toContain('token-abc')
    expect(out.logs[0].message).not.toContain('Users')
  })
})

describe('sandbox timeouts in async work (B8)', () => {
  it('stops a loop after await and keeps the logs', async () => {
    const out = await run(
      "(async () => { console.log('start'); await null; while (true) {} })()",
      300
    )
    expect(out).toEqual({
      logs: [{ level: 'log', message: 'start', kind: 'text' }],
      error: 'Timed out after 300ms'
    })
  })

  it('stops a loop in a promise job queued before a sync result', async () => {
    const out = await run(
      "Promise.resolve().then(() => { while (true) {} }); console.log('hi'); 42",
      300
    )
    expect(out.error).toBe('Timed out after 300ms')
    expect(out.logs.map((log) => log.message)).toEqual(['hi'])
  })

  it('stops a loop after await inside a timer, and in a result getter', async () => {
    const timer = await run(
      "setTimeout(async () => { console.log('in timer'); await null; for (;;) {} }, 5); new Promise(() => {})",
      300
    )
    expect(timer.error).toBe('Timed out after 300ms')
    expect(timer.logs.map((log) => log.message)).toEqual(['in timer'])
    const getter = await run('(async () => ({ get x() { while (true) {} } }))()', 300)
    expect(getter.error).toBe('Timed out after 300ms')
  })
})

describe('sandbox results the script cannot forge (B10)', () => {
  it('ignores script-supplied logs and non-string messages in a forged result', async () => {
    const out = await run(`
      Object.prototype.toJSON = function () {
        if (this && this.op === 'done') {
          const o = (v) => Object.assign(Object.create(null), v)
          return o({ op: 'done', result: o({ result: 'fine', logs: [o({ level: 'log', message: o({ not: 'a string' }) })] }) })
        }
        return this
      }
      1`)
    expect(out.logs).toEqual([])
    expect(typeof (out.result ?? '')).toBe('string')
  })

  it('coerces log fields from a tampered console', async () => {
    const out = await run(`
      Object.prototype.toJSON = function () {
        return this && this.op === 'log' ? { op: 'log', log: { level: 'evil', message: { x: 1 }, kind: 'table', table: [[1, { a: 2 }]] } } : this
      }
      console.log('x'); delete Object.prototype.toJSON; 1`)
    expect(out.logs[0]).toEqual({ level: 'log', message: '', kind: 'table', table: [['1', '']] })
  })
})

describe('sandbox modules (B11)', () => {
  const modulePages = [
    makePage({
      id: 'money',
      title: 'money',
      spaceId: 'ws',
      type: 'javascript',
      content:
        "console.log('money loaded'); module.exports = { Money: class Money { constructor(n) { this.n = n } } }"
    }),
    makePage({
      id: 'rates',
      title: 'rates',
      spaceId: 'ws',
      type: 'javascript',
      content: "const { Money } = require('money'); module.exports = new Money(1)"
    }),
    makePage({
      id: 'a',
      title: 'a',
      spaceId: 'ws',
      type: 'javascript',
      content: "exports.early = 1; const b = require('b'); exports.seen = b.seen; exports.late = 2"
    }),
    makePage({
      id: 'b',
      title: 'b',
      spaceId: 'ws',
      type: 'javascript',
      content: "const a = require('a'); exports.seen = JSON.stringify(a)"
    })
  ]

  it('runs each page once per run', async () => {
    const out = await runWith(
      "const { Money } = require('money'); const rate = require('rates'); [rate instanceof Money, require('money') === require('money')].join()",
      { pages: modulePages }
    )
    expect(out.result).toBe('true,true')
    expect(out.logs.map((log) => log.message)).toEqual(['money loaded'])
  })

  it('gives a cycle the partial exports, like Node', async () => {
    const out = await runWith("require('a').seen", { pages: modulePages })
    expect(out.result).toBe('{"early":1}')
  })
})

describe('sandbox uncaught errors (B12)', () => {
  it('fails the run on an error thrown in a timer or a microtask, as Node would exit', async () => {
    expect((await run("queueMicrotask(() => { throw new Error('boom') }); 'ok'")).error).toBe(
      'boom'
    )
    const timer = await run(
      "setTimeout(() => { throw new Error('late') }, 0); new Promise((r) => setTimeout(() => r('done'), 50))"
    )
    expect(timer.error).toBe('late')
  })

  it('cannot see an unhandled rejection: QuickJS gives no rejection tracker', async () => {
    const out = await run("(async () => { throw new Error('boom') })(); 'ok'")
    expect(out).toEqual({ logs: [], result: 'ok', resultKind: 'text' })
  })
})

describe('sandbox engine', () => {
  it('uses the local time zone for dates', async () => {
    const offsets = [new Date(2026, 0, 15), new Date(2026, 6, 15)].map((date) =>
      date.getTimezoneOffset()
    )
    const out = await run(
      '[new Date(2026, 0, 15).getTimezoneOffset(), new Date(2026, 6, 15).getTimezoneOffset()].join()'
    )
    expect(out.result).toBe(offsets.join())
  })

  it('prints an error with its name, message, and the script frames', async () => {
    const out = await run("console.log(new TypeError('bad thing')); 1")
    expect(out.logs[0].message).toMatch(/^TypeError: bad thing\n {4}at /)
    expect(out.logs[0].message).not.toContain('paper-helpers')
  })

  it('caps live timers', async () => {
    const out = await run('for (let i = 0; i < 20000; i++) setTimeout(() => {}, 1e6)')
    expect(out.error).toBe('Too many timers')
  })
})

describe('sandbox page saves', () => {
  const guide = makePage({ id: 'paper:guide', title: 'Guide', spaceId: 'ws', type: 'javascript' })
  const sample = makePage({
    id: 'paper:guide:orders',
    title: 'orders',
    spaceId: 'ws',
    content: 'order_id,qty\n1001,3\n',
    locked: true
  })

  it('collects a converted page and returns what a later read gives', async () => {
    const out = await run('$json.save("Data copy", $csv("Data"))')
    expect(out.error).toBeUndefined()
    expect(out.saves).toEqual([
      {
        type: 'json',
        title: 'Data copy',
        content: '[\n  {\n    "n": 1\n  },\n  {\n    "n": 2\n  }\n]\n'
      }
    ])
    expect(out.resultObject).toEqual([{ n: 1 }, { n: 2 }])
    expect(out).not.toHaveProperty('saved')
    expect(out).not.toHaveProperty('unsaved')
  })

  it('writes CSV from a table, rows, a JSON value, and CSV text', async () => {
    const out = await run(`
      $csv.save("a", $csv("Data").assign({ twice: (row) => row.n * 2 }))
      $csv.save("b.csv", [{ id: 1, tags: ["x", "y"], at: { city: "Oslo" }, day: $date(2026, 3, 2) }])
      $csv.save("c", { data: [{ name: "Ada" }, { name: 'Bo "B"' }] })
      $csv.save("d", "x,y\\n1,2\\n")
      $csv.save("e", [])
    `)
    expect(out.error).toBeUndefined()
    expect(out.saves?.map((save) => [save.title, save.content])).toEqual([
      ['a', 'n,twice\n1,2\n2,4\n'],
      ['b', 'id,tags,at.city,day\n1,"[""x"",""y""]",Oslo,2026-03-02\n'],
      ['c', 'name\nAda\n"Bo ""B"""\n'],
      ['d', 'x,y\n1,2\n'],
      ['e', '']
    ])
  })

  it('reads back what it saved, by $csv, $json, and import', async () => {
    const out = await run(`
      const before = require("Data.csv").length
      $csv.save("Data", [{ n: 7 }])
      $json.save("fresh", { ok: true })
      $json.save("fresh", { ok: false, again: 1 })
      console.log(before, $csv("Data").rows, require("Data.csv").length, $json("fresh"), require("fresh").again)
    `)
    expect(out.error).toBeUndefined()
    expect(out.logs[0].message).toBe('2 [ { n: 7 } ] 1 { ok: false, again: 1 } 1')
    expect(out.saves).toEqual([
      { type: 'csv', title: 'Data', content: 'n\n7\n' },
      { type: 'json', title: 'fresh', content: '{\n  "ok": false,\n  "again": 1\n}\n' }
    ])
  })

  it('saves next to the running page, whichever module called', async () => {
    const extra = [
      makePage({
        id: 'm2',
        title: 'writer',
        spaceId: 'ws',
        type: 'javascript',
        folderId: 'reports',
        content: 'exports.write = () => $json.save("Data", { at: "saved" })'
      })
    ]
    const out = await runWith(
      'require("Workshop/Reports/writer").write(); [$json("Workshop//Data").at, $json("Workshop/Reports/Data").at].join()',
      { pages: [...pages, ...extra] }
    )
    expect(out.result).toBe('saved,reports')
  })

  it('refuses a locked page and a title several pages share', async () => {
    const extra = [
      makePage({ id: 'l1', title: 'Frozen', spaceId: 'ws', locked: true }),
      makePage({ id: 'd1', title: 'Twin', spaceId: 'ws' }),
      makePage({ id: 'd2', title: 'Twin', spaceId: 'ws' })
    ]
    const go = (source: string): ReturnType<typeof runInSandbox> =>
      runWith(source, { pages: [...pages, ...extra] })
    const locked = await go('$csv.save("Frozen", [{ a: 1 }])')
    expect(locked.error).toBe(
      '"Frozen" is locked, so it was not replaced. Unlock it, or save under another name.'
    )
    expect(locked.saves).toBeUndefined()
    expect((await go('$csv.save("Twin", [{ a: 1 }])')).error).toBe(
      '2 CSV pages here are titled "Twin". Rename one so the save knows which to replace.'
    )
    const caught = await go('try { $csv.save("Frozen", [{ a: 1 }]) } catch {}; $json.save("ok", 1)')
    expect(caught.saves?.map((save) => save.title)).toEqual(['ok'])
  })

  it('saves nothing when the script fails or times out, and says so', async () => {
    const reason = 'The script failed, so nothing was saved.'
    const failed = await run(
      '$json.save("a", [1]); $csv.save("b", [{ x: 1 }]); throw new Error("no")'
    )
    expect(failed.error).toBe('no')
    expect(failed.saves).toBeUndefined()
    expect(failed.unsaved).toEqual([
      { title: 'a', type: 'json', reason },
      { title: 'b', type: 'csv', reason }
    ])
    const late = await run('$json.save("a", [1]); for (;;) {}', 200)
    expect(late.error).toBe('Timed out after 200ms')
    expect(late.saves).toBeUndefined()
    expect(late.unsaved).toEqual([{ title: 'a', type: 'json', reason }])
    const rejected = await run('$json.save("a", [1]); Promise.reject(new Error("later"))')
    expect(rejected.saves).toBeUndefined()
    expect(rejected.unsaved).toHaveLength(1)
  })

  it('masks secrets in saved content and titles, and keeps JSON valid', async () => {
    const secrets = { API_KEY: 'sk-live-12345', QUOTED: 'say "hi", ok', PIN: '482913' }
    const out = await runWith(
      `
      $csv.save("keys", [{ key: $secret("API_KEY"), note: $secret("QUOTED") }])
      $json.save("config", { key: $secret("API_KEY"), note: $secret("QUOTED"), pin: 482913, list: [1482913] })
      $json.save("for " + $secret("API_KEY"), [$secret("API_KEY")])
      $csv.save("raw", "token\\n" + $secret("API_KEY") + "\\n")
    `,
      { secrets }
    )
    expect(out.error).toBeUndefined()
    const text = JSON.stringify(out.saves)
    for (const leak of ['sk-live', 'say ', '482913']) expect(text).not.toContain(leak)
    const [keys, config, titled, raw] = out.saves ?? []
    expect(keys.content).toBe('key,note\n$secret(API_KEY),"$secret(QUOTED)"\n')
    expect(JSON.parse(config.content)).toEqual({
      key: '$secret(API_KEY)',
      note: '$secret(QUOTED)',
      pin: '$secret(PIN)',
      list: ['1$secret(PIN)']
    })
    expect(titled.title).toBe('for $secret(API_KEY)')
    expect(JSON.parse(titled.content)).toEqual(['$secret(API_KEY)'])
    expect(raw.content).toBe('token\n$secret(API_KEY)\n')
  })

  it('limits how many pages, how much text, and which names', async () => {
    // Saving megabytes is slow on CI runners; the limits, not the clock, are under test.
    const error = async (source: string): Promise<string | undefined> =>
      (await run(source, 60_000)).error
    expect(await error(`for (let i = 0; i <= ${MAX_SAVES}; i++) $json.save("p" + i, i)`)).toBe(
      `A run can save at most ${MAX_SAVES} pages`
    )
    expect(await error(`$csv.save("big", "x".repeat(${MAX_SAVE_CHARS + 1}))`)).toBe(
      '"big" is too large to save: 2,000,001 characters, and a page can hold 2,000,000'
    )
    expect(
      await error(
        `const text = "x".repeat(${MAX_SAVE_CHARS}); for (let i = 0; i < 5; i++) $csv.save("p" + i, text)`
      )
    ).toBe('A run can save at most 8,000,000 characters across its pages')
    expect(await error('$json.save("Reports/summary", 1)')).toBe(
      '"Reports/summary" has a slash. A page is saved next to its script, by title'
    )
    expect(await error('$json.save("  ", 1)')).toBe('A saved page needs a name')
    expect(await error('$json.save(42, 1)')).toBe('Pass a page name as a string')
    expect(await error(`$json.save("${'t'.repeat(121)}", 1)`)).toBe(
      'A page name can be at most 120 characters'
    )
    expect(await error('$json.save("x")')).toBe(
      '$json.save takes a name and a value, like $json.save("summary", rows)'
    )
    expect(await error('$json.save("x", () => 1)')).toBe(
      'There is nothing to write as JSON. Pass a list, an object, or a table.'
    )
    expect(await error('$csv.save("x", 5)')).toBe(
      'A single value cannot become a table. Pass a list, an object, or CSV text.'
    )
    expect(await error('const a = []; a.push(a); $json.save("x", a)')).toMatch(
      /^This value cannot be written as JSON \(/
    )
    const many = await run(`for (let i = 0; i < 50; i++) $json.save("same", i); $json("same")`)
    expect(many.result).toBe('49')
    expect(many.saves).toHaveLength(1)
  }, 120_000)

  it('lets a Guide run read back a save over a locked sample', async () => {
    const out = await runInSandbox(
      {
        language: 'javascript',
        source:
          '$csv.save("orders", $csv("orders").assign({ big: (row) => row.qty > 2 })); $csv("orders").columns.join()',
        context: { page: guide, pages: [sample, ...pages], spaces, folders }
      },
      prelude
    )
    expect(out.error).toBeUndefined()
    expect(out.result).toBe('order_id,qty,big')
    expect(out.saves).toHaveLength(1)
  })
})

describe('helper library in the script engine', () => {
  const orders = makePage({
    id: 'o1',
    title: 'orders',
    spaceId: 'ws',
    content:
      'order_id,region,status,qty,sku\n1,East,paid,3,TEA\n2,West,paid,2,MUG\n3,East,pending,1,TEA\n'
  })
  const go = async (source: string): Promise<string | undefined> => {
    const out = await runInSandbox(
      {
        language: 'javascript',
        source,
        context: { page: script, pages: [orders, ...pages], spaces, folders }
      },
      prelude
    )
    if (out.error) throw new Error(out.error)
    return out.result
  }

  it('converts CSV and JSON both ways', async () => {
    expect(await go('$json.stringify($csv("orders").select("order_id", "qty"), 0)')).toBe(
      '[{"order_id":1,"qty":3},{"order_id":2,"qty":2},{"order_id":3,"qty":1}]'
    )
    expect(await go('$csv.stringify($json.parse("[{\'a\': 1, /* c */ }]"))')).toBe('a\n1\n')
    expect(await go('$csv.parse("x,y\\n1,2").columns.join()')).toBe('x,y')
    expect(await go('$Table.from({ data: [{ a: 1 }] }).toMarkdown()')).toBe('| a |\n| --- |\n| 1 |')
    expect(await go('$json.toTable([{ a: { b: 1 } }]).columns.join()')).toBe('a.b')
  })

  it('reshapes, ranks, and summarises', async () => {
    expect(await go('JSON.stringify($csv("orders").pivot("region", "status", "qty").rows)')).toBe(
      '[{"region":"East","paid":3,"pending":1},{"region":"West","paid":2,"pending":null}]'
    )
    expect(await go('$csv("orders").describe().find("column", "qty").mean')).toBe('2')
    expect(await go('$csv("orders").rank("qty").pluck("rank").join()')).toBe('1,2,3')
    expect(
      await go(
        '$csv("orders").groupBy("region").map((rows, key) => key.region + rows.length).join()'
      )
    ).toBe('East2,West1')
    expect(await go('$csv("orders").cast({ qty: "string" }).first().qty')).toBe('3')
    expect(await go('$csv("orders").countBy("sku").toTsv()')).toBe('sku\tcount\nTEA\t2\nMUG\t1')
  })

  it('has JSON tools, dates, and formatting without Intl', async () => {
    expect(await go('$json.get({ a: [{ b: 7 }] }, "a[0].b")')).toBe('7')
    expect(await go('$json.paths($json.set({}, "x.y", 1)).join()')).toBe('x.y')
    expect(await go('$json.diff({ a: 1 }, { a: 2 }).length')).toBe('1')
    expect(await go('$date.parse("02/03/2026", "DD/MM/YYYY").addBusinessDays(5).toString()')).toBe(
      '2026-03-09'
    )
    expect(await go('$date.range("2026-01-01", "2026-01-03").length')).toBe('3')
    expect(await go('$date("2026-08-18").isoWeek + "/" + $date("2026-08-18").quarter')).toBe('34/3')
    expect(
      await go(
        '[$fmt.number(1234567.891), $fmt.money(-3.5, "€"), $fmt.percent(0.125, 1), $fmt.bytes(1536), $fmt.duration(3900000), $fmt.plural(2, "city"), $fmt.slug("Héllo Wörld"), $fmt.title("big dog")].join("|")'
      )
    ).toBe('1,234,567.89|-€3.50|12.5%|1.5 KB|1h 5m|2 cities|hello-world|Big Dog')
  })

  it('gives readable errors', async () => {
    await expect(go('$csv("orders").top("price")')).rejects.toThrow(
      'top: no column "price". The columns are order_id, region, status, qty, sku.'
    )
    await expect(go('$csv("orders").groupBy("region").agg({ qty: "avg" })')).rejects.toThrow(
      'Unknown aggregate "avg" for "qty"'
    )
    await expect(go('$fmt.money("lots")')).rejects.toThrow('$fmt.money takes a number')
  })
})
