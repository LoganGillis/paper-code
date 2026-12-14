import { describe, expect, it } from 'vitest'
import { $date } from './dates'
import {
  clone,
  deepEqual,
  deepMerge,
  flatten,
  getPath,
  jsonDiff,
  leafPaths,
  omit,
  parseJsonLoose,
  pick,
  setPath,
  sortKeys,
  unflatten
} from './json-tools'
import { csvStatics, jsonStatics } from './pages'
import { $Table } from './table'

const user = { name: 'Ada', tags: ['x', 'y'], address: { city: 'Oslo', zip: '0150' } }

describe('$json paths', () => {
  it('gets by path, with a fallback', () => {
    expect(getPath(user, 'address.city')).toBe('Oslo')
    expect(getPath(user, 'tags[1]')).toBe('y')
    expect(getPath(user, ['tags', 0])).toBe('x')
    expect(getPath(user, 'address.country', 'NO')).toBe('NO')
    expect(getPath(user, 'name.length')).toBeUndefined()
    expect(getPath(user, '')).toBe(user)
    expect(() => getPath(user, 5 as unknown as object)).not.toThrow()
    expect(() => getPath(user, {} as unknown as string)).toThrow('takes a path')
  })

  it('sets by path on a copy', () => {
    const next = setPath(user, 'address.city', 'Bergen') as typeof user
    expect(next.address.city).toBe('Bergen')
    expect(user.address.city).toBe('Oslo')
    expect(next.tags).toBe(user.tags)
    expect(setPath({}, 'a.b[1]', 1)).toEqual({ a: { b: [undefined, 1] } })
    expect(setPath(user, 'tags[0]', 'z')).toMatchObject({ tags: ['z', 'y'] })
    const polluted = setPath({}, '__proto__.hacked', true) as Record<string, unknown>
    expect(({} as Record<string, unknown>).hacked).toBeUndefined()
    expect(Object.keys(polluted)).toEqual(['__proto__'])
  })

  it('picks, omits, merges, and clones', () => {
    expect(pick(user, ['name', 'nope'])).toEqual({ name: 'Ada' })
    expect(pick(user, [['name', 'tags']])).toEqual({ name: 'Ada', tags: ['x', 'y'] })
    expect(omit(user, ['tags', 'address'])).toEqual({ name: 'Ada' })
    expect(() => pick([1], ['a'])).toThrow('$json.pick takes an object')
    const merged = deepMerge(user, { address: { city: 'Bergen' }, tags: ['q'] }) as typeof user
    expect(merged).toEqual({ name: 'Ada', tags: ['q'], address: { city: 'Bergen', zip: '0150' } })
    expect(user.address.city).toBe('Oslo')
    const copy = clone(user)
    expect(copy).toEqual(user)
    expect(copy.address).not.toBe(user.address)
  })

  it('compares and diffs', () => {
    expect(deepEqual({ a: 1, b: [1, 2] }, { b: [1, 2], a: 1 })).toBe(true)
    expect(deepEqual({ a: 1 }, { a: 1, b: undefined })).toBe(false)
    expect(deepEqual($date('2026-03-02'), '2026-03-02')).toBe(true)
    expect(jsonDiff({ a: 1, b: { c: 2 }, l: [1] }, { a: 1, b: { c: 3 }, l: [1, 2], n: 0 })).toEqual(
      [
        { path: 'b.c', change: 'changed', from: 2, to: 3 },
        { path: 'l[1]', change: 'added', to: 2 },
        { path: 'n', change: 'added', to: 0 }
      ]
    )
  })

  it('flattens, unflattens, sorts keys, and lists paths', () => {
    const flat = flatten(user)
    expect(flat).toEqual({
      name: 'Ada',
      'tags[0]': 'x',
      'tags[1]': 'y',
      'address.city': 'Oslo',
      'address.zip': '0150'
    })
    expect(unflatten(flat)).toEqual(user)
    expect(flatten({ a: {}, b: [] })).toEqual({ a: {}, b: [] })
    expect(JSON.stringify(sortKeys({ b: 1, a: { d: 1, c: 2 } }))).toBe('{"a":{"c":2,"d":1},"b":1}')
    expect(leafPaths(user)).toEqual(Object.keys(flat))
    expect(() => flatten(3)).toThrow('$json.flatten takes an object or a list')
  })
})

describe('$json.parse', () => {
  it('accepts comments, trailing commas, and single quotes', () => {
    expect(
      parseJsonLoose("{\n  // note\n  \"a\": [1, 2,],\n  /* x */ 'b': 'it\\'s \"q\"',\n}")
    ).toEqual({
      a: [1, 2],
      b: 'it\'s "q"'
    })
    expect(parseJsonLoose('"// not a comment"')).toBe('// not a comment')
  })

  it('says where the mistake is', () => {
    expect(() => parseJsonLoose('{\n  "a": 1\n  "b": 2\n}')).toThrow(
      /^Invalid JSON at line 3, column 3/
    )
    expect(() => parseJsonLoose('  ')).toThrow('empty')
  })
})

describe('$csv and $json statics', () => {
  const saved: Array<[string, unknown, string]> = []
  const csv = csvStatics((type, title, content) => saved.push([type, title, content]))
  const json = jsonStatics((type, title, content) => saved.push([type, title, content]))

  it('converts both ways in one line each', () => {
    const table = csv.parse('a,b\n1,x\n2,y\n')
    expect(json.stringify(table, 0)).toBe('[{"a":1,"b":"x"},{"a":2,"b":"y"}]')
    expect(csv.stringify(json.parse('[{"a":1,"b":{"c":2}}]'))).toBe('a,b.c\n1,2\n')
    expect(json.toTable({ rows: [{ a: 1 }] })).toBeInstanceOf($Table)
    expect(json.save('copy', table)).toEqual([
      { a: 1, b: 'x' },
      { a: 2, b: 'y' }
    ])
    expect(csv.save('back', json.parse('[{"a":1}]')).rows).toEqual([{ a: 1 }])
    expect(saved.map(([type, title]) => `${type}:${String(title)}`)).toEqual([
      'json:copy',
      'csv:back'
    ])
  })
})
