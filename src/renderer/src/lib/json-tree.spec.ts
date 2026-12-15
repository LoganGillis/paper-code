import { describe, expect, it } from 'vitest'
import { parseJsonExact } from '@shared/json-text'
import {
  ancestorsOf,
  copyText,
  countLabel,
  expandBelow,
  expandTo,
  filterTree,
  flattenTree,
  indexOfPath,
  keyLabel,
  kindOf,
  matchRange,
  openRows,
  parentIndex,
  previewLabel,
  startLevel,
  toggleRow,
  valueLabel,
  type TreeExpansion,
  type TreeRows
} from './json-tree'

const doc = {
  meta: { count: 2, 'first name': 'Ada' },
  items: [
    { id: 1, tags: ['a', 'b'], address: { city: 'Oslo', zip: null } },
    { id: 2, tags: [], address: { city: 'Rome', zip: '00100' } }
  ],
  ok: true
}

/** Each row as its depth, its path, and `+` (closed) or `-` (open) for one with children. */
function shape(tree: TreeRows): string[] {
  return tree.rows.map((row) => {
    const mark = row.count === 0 ? '' : row.open ? ' -' : ' +'
    return `${row.depth} ${row.path || '(root)'}${mark}`
  })
}

function paths(tree: TreeRows): string[] {
  return tree.rows.map((row) => row.path)
}

function toggle(
  root: unknown,
  tree: TreeRows,
  expansion: TreeExpansion,
  path: string,
  cap?: number
): { tree: TreeRows; expansion: TreeExpansion } {
  return toggleRow(root, tree, indexOfPath(tree.rows, path), expansion, cap)
}

describe('flattenTree', () => {
  it('lists the root and its children at level 1', () => {
    expect(shape(flattenTree(doc, expandTo(1)))).toEqual([
      '0 (root) -',
      '1 meta +',
      '1 items +',
      '1 ok'
    ])
  })

  it('opens one more depth per level', () => {
    expect(shape(flattenTree(doc, expandTo(2)))).toEqual([
      '0 (root) -',
      '1 meta -',
      '2 meta.count',
      '2 meta["first name"]',
      '1 items -',
      '2 items[0] +',
      '2 items[1] +',
      '1 ok'
    ])
    expect(shape(flattenTree(doc, expandTo(0)))).toEqual(['0 (root) +'])
  })

  it('opens everything at Infinity, in document order', () => {
    const tree = flattenTree(doc, expandTo(Infinity))
    expect(tree.capped).toBe(false)
    expect(shape(tree)).toEqual([
      '0 (root) -',
      '1 meta -',
      '2 meta.count',
      '2 meta["first name"]',
      '1 items -',
      '2 items[0] -',
      '3 items[0].id',
      '3 items[0].tags -',
      '4 items[0].tags[0]',
      '4 items[0].tags[1]',
      '3 items[0].address -',
      '4 items[0].address.city',
      '4 items[0].address.zip',
      '2 items[1] -',
      '3 items[1].id',
      '3 items[1].tags',
      '3 items[1].address -',
      '4 items[1].address.city',
      '4 items[1].address.zip',
      '1 ok'
    ])
  })

  it('describes each row', () => {
    const { rows } = flattenTree(doc, expandTo(Infinity))
    expect(rows[0]).toEqual({
      path: '',
      depth: 0,
      key: null,
      value: doc,
      kind: 'object',
      count: 3,
      open: true
    })
    const row = (path: string): object => {
      const { key, kind, count, open, value } = rows[indexOfPath(rows, path)]
      return { key, kind, count, open, value }
    }
    expect(row('meta.count')).toEqual({
      key: 'count',
      kind: 'number',
      count: 0,
      open: false,
      value: 2
    })
    expect(row('items')).toMatchObject({ key: 'items', kind: 'array', count: 2, open: true })
    expect(row('items[1]')).toMatchObject({ key: 1, kind: 'object', count: 3, open: true })
    expect(row('items[1].tags')).toMatchObject({
      key: 'tags',
      kind: 'array',
      count: 0,
      open: false
    })
    expect(row('items[0].address.zip')).toMatchObject({ key: 'zip', kind: 'null', value: null })
    expect(row('ok')).toMatchObject({ key: 'ok', kind: 'boolean', value: true })
    expect(row('items[0].tags[1]')).toMatchObject({ key: 1, kind: 'string', value: 'b' })
  })

  it('gives a plain value or an empty list one row that cannot open', () => {
    for (const root of [42, 'text', null, true, [], {}]) {
      const tree = flattenTree(root, expandTo(Infinity))
      expect(tree.rows).toHaveLength(1)
      expect(tree.rows[0]).toMatchObject({ path: '', depth: 0, key: null, count: 0, open: false })
    }
  })

  it('writes paths as JS accessors', () => {
    const root = { 'a b': [{ 'x-y': 1, $ok: 2, '': 3, '1st': 4 }], 'say "hi"': { _z: null } }
    expect(paths(flattenTree(root, expandTo(Infinity)))).toEqual([
      '',
      '["a b"]',
      '["a b"][0]',
      '["a b"][0]["x-y"]',
      '["a b"][0].$ok',
      '["a b"][0][""]',
      '["a b"][0]["1st"]',
      '["say \\"hi\\""]',
      '["say \\"hi\\""]._z'
    ])
    expect(paths(flattenTree([[1], { a: [2] }], expandTo(Infinity)))).toEqual([
      '',
      '[0]',
      '[0][0]',
      '[1]',
      '[1].a',
      '[1].a[0]'
    ])
  })

  it('flips the rows in toggled', () => {
    const expansion = { ...expandTo(1), toggled: new Set(['meta', 'items', 'items[1]', '']) }
    expect(shape(flattenTree(doc, expansion))).toEqual(['0 (root) +'])
    const open = { ...expandTo(1), toggled: new Set(['items', 'items[1]', 'ok', 'items[1].tags']) }
    expect(shape(flattenTree(doc, open))).toEqual([
      '0 (root) -',
      '1 meta +',
      '1 items -',
      '2 items[0] +',
      '2 items[1] -',
      '3 items[1].id',
      '3 items[1].tags',
      '3 items[1].address +',
      '1 ok'
    ])
    const closed = { ...expandTo(Infinity), toggled: new Set(['items']) }
    expect(shape(flattenTree(doc, closed))).toEqual([
      '0 (root) -',
      '1 meta -',
      '2 meta.count',
      '2 meta["first name"]',
      '1 items +',
      '1 ok'
    ])
  })

  it('walks only what is open', () => {
    let reads = 0
    const lazy = new Proxy(
      { a: 1 },
      {
        ownKeys(target) {
          reads += 1
          return Reflect.ownKeys(target)
        }
      }
    )
    const root = { closed: [lazy, lazy, lazy], open: [1] }
    flattenTree(root, { ...expandTo(1), toggled: new Set(['open']) })
    expect(reads).toBe(0)
    flattenTree(root, expandTo(2))
    expect(reads).toBe(3)
  })

  it('survives very deep nesting', () => {
    let deep: unknown = 1
    for (let depth = 0; depth < 20000; depth += 1) deep = [deep]
    const tree = flattenTree(deep, expandTo(Infinity))
    expect(tree.rows).toHaveLength(20001)
    expect(tree.rows[20000]).toMatchObject({ depth: 20000, kind: 'number', value: 1 })
    expect(filterTree(deep, '1').rows).toHaveLength(20001)
  })
})

describe('row cap', () => {
  const list = Array.from({ length: 50 }, (_, index) => ({ id: index, tags: ['x', 'y'] }))

  it('stops at the cap and says so', () => {
    const all = flattenTree(list, expandTo(Infinity))
    expect(all.rows).toHaveLength(1 + 50 * 5)
    expect(all.capped).toBe(false)
    const cut = flattenTree(list, expandTo(Infinity), 100)
    expect(cut.capped).toBe(true)
    expect(paths(cut)).toEqual(paths(all).slice(0, 100))
  })

  it('is not capped when the rows just fit', () => {
    expect(flattenTree(list, expandTo(Infinity), 251).capped).toBe(false)
    expect(flattenTree(list, expandTo(Infinity), 250).capped).toBe(true)
    expect(flattenTree(list, expandTo(1), 51).capped).toBe(false)
  })

  it('lists again from the top when a capped tree is toggled', () => {
    const expansion = expandTo(Infinity)
    const cut = flattenTree(list, expansion, 100)
    const next = toggle(list, cut, expansion, '[0]', 100)
    expect(next.tree).toEqual(flattenTree(list, next.expansion, 100))
    expect(next.tree.rows).toHaveLength(100)
    expect(next.tree.rows[2].path).toBe('[1]')
  })

  it('caps a row that opens past the cap', () => {
    const expansion = expandTo(1)
    const tree = flattenTree(list, expansion, 53)
    expect(tree.rows).toHaveLength(51)
    const fits = toggle(list, tree, expansion, '[3]', 53)
    expect(fits.tree.rows).toHaveLength(53)
    expect(fits.tree.capped).toBe(false)
    const over = toggle(list, fits.tree, fits.expansion, '[4]', 53)
    expect(over.tree).toEqual(flattenTree(list, over.expansion, 53))
    expect(over.tree.capped).toBe(true)
    expect(over.tree.rows).toHaveLength(53)
  })
})

describe('toggleRow', () => {
  it('opens and closes one row in place', () => {
    const start = expandTo(1)
    const opened = toggle(doc, flattenTree(doc, start), start, 'items')
    expect(shape(opened.tree)).toEqual([
      '0 (root) -',
      '1 meta +',
      '1 items -',
      '2 items[0] +',
      '2 items[1] +',
      '1 ok'
    ])
    expect([...opened.expansion.toggled]).toEqual(['items'])
    const closed = toggle(doc, opened.tree, opened.expansion, 'items')
    expect(shape(closed.tree)).toEqual(['0 (root) -', '1 meta +', '1 items +', '1 ok'])
    expect(closed.expansion.toggled.size).toBe(0)
  })

  it('does not change the list or the expansion it was given', () => {
    const start = expandTo(1)
    const tree = flattenTree(doc, start)
    const before = shape(tree)
    toggle(doc, tree, start, 'items')
    expect(shape(tree)).toEqual(before)
    expect(start.toggled.size).toBe(0)
  })

  it('remembers what was open below a row that closes', () => {
    let state = { tree: flattenTree(doc, expandTo(1)), expansion: expandTo(1) }
    for (const path of ['items', 'items[1]', 'items[1].address', 'items']) {
      state = toggle(doc, state.tree, state.expansion, path)
    }
    expect(shape(state.tree)).toEqual(['0 (root) -', '1 meta +', '1 items +', '1 ok'])
    state = toggle(doc, state.tree, state.expansion, 'items')
    expect(shape(state.tree)).toEqual([
      '0 (root) -',
      '1 meta +',
      '1 items -',
      '2 items[0] +',
      '2 items[1] -',
      '3 items[1].id',
      '3 items[1].tags',
      '3 items[1].address -',
      '4 items[1].address.city',
      '4 items[1].address.zip',
      '1 ok'
    ])
  })

  it('leaves plain values and empty lists alone', () => {
    const start = expandTo(Infinity)
    const tree = flattenTree(doc, start)
    for (const path of ['ok', 'items[1].tags', 'meta.count']) {
      const next = toggle(doc, tree, start, path)
      expect(next.tree).toBe(tree)
      expect(next.expansion).toBe(start)
    }
    expect(toggleRow(doc, tree, 999, start).tree).toBe(tree)
  })

  it('closes the root', () => {
    const start = expandTo(2)
    const closed = toggle(doc, flattenTree(doc, start), start, '')
    expect(shape(closed.tree)).toEqual(['0 (root) +'])
    const again = toggle(doc, closed.tree, closed.expansion, '')
    expect(again.tree).toEqual(flattenTree(doc, start))
  })

  it('always matches listing the tree afresh', () => {
    let seed = 7
    const random = (limit: number): number => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff
      return seed % limit
    }
    const build = (depth: number): unknown => {
      const pick = random(depth > 4 ? 3 : 6)
      if (pick === 0) return random(100)
      if (pick === 1) return `s${random(100)}`
      if (pick === 2) return random(2) === 0 ? null : random(2) === 0
      const size = random(5)
      if (pick === 3) return Array.from({ length: size }, () => build(depth + 1))
      const record: Record<string, unknown> = {}
      for (let index = 0; index < size; index += 1) {
        record[random(3) === 0 ? `key ${index}` : `k${index}`] = build(depth + 1)
      }
      return record
    }
    for (let round = 0; round < 40; round += 1) {
      const root = [build(0), build(0), build(0)]
      let expansion = expandTo([0, 1, 2, 3, Infinity][random(5)])
      if (random(3) === 0) expansion = expandBelow(expansion, '[1]')
      let tree = flattenTree(root, expansion)
      for (let step = 0; step < 30; step += 1) {
        const next = toggleRow(root, tree, random(tree.rows.length), expansion)
        tree = next.tree
        expansion = next.expansion
        expect(tree).toEqual(flattenTree(root, expansion))
      }
    }
  })
})

describe('expandBelow', () => {
  it('opens a row and everything under it', () => {
    const expansion = expandBelow(expandTo(1), 'items')
    expect(shape(flattenTree(doc, expansion))).toEqual([
      '0 (root) -',
      '1 meta +',
      '1 items -',
      '2 items[0] -',
      '3 items[0].id',
      '3 items[0].tags -',
      '4 items[0].tags[0]',
      '4 items[0].tags[1]',
      '3 items[0].address -',
      '4 items[0].address.city',
      '4 items[0].address.zip',
      '2 items[1] -',
      '3 items[1].id',
      '3 items[1].tags',
      '3 items[1].address -',
      '4 items[1].address.city',
      '4 items[1].address.zip',
      '1 ok'
    ])
  })

  it('forgets toggles below the row and keeps the others', () => {
    const start = {
      ...expandTo(1),
      toggled: new Set(['items', 'items[0]', 'items[0].address', 'meta', 'itemsX'])
    }
    const expansion = expandBelow(start, 'items')
    expect([...expansion.toggled].sort()).toEqual(['itemsX', 'meta'])
    expect([...expansion.deep]).toEqual(['items'])
    expect(start.toggled.size).toBe(5)
  })

  it('lets a row inside close again', () => {
    const expansion = expandBelow(expandTo(1), 'items')
    const tree = flattenTree(doc, expansion)
    const next = toggle(doc, tree, expansion, 'items[0]')
    expect(shape(next.tree).slice(0, 5)).toEqual([
      '0 (root) -',
      '1 meta +',
      '1 items -',
      '2 items[0] +',
      '2 items[1] -'
    ])
    const back = toggle(doc, next.tree, next.expansion, 'items[0]')
    expect(back.tree).toEqual(tree)
  })

  it('replaces deeper expansions it covers, and works from the root', () => {
    const inner = expandBelow(expandTo(1), 'items[0].address')
    const outer = expandBelow(inner, 'items')
    expect([...outer.deep]).toEqual(['items'])
    const all = expandBelow(outer, '')
    expect([...all.deep]).toEqual([''])
    expect(flattenTree(doc, all)).toEqual(flattenTree(doc, expandTo(Infinity)))
  })
})

describe('openRows', () => {
  it('brings a filtered row into view in the whole tree', () => {
    const found = filterTree(doc, 'rome')
    const at = indexOfPath(found.rows, 'items[1].address.city')
    const chain = ancestorsOf(found.rows, at)
    expect(chain.map((row) => row.path)).toEqual(['items[1].address', 'items[1]', 'items', ''])
    const expansion = openRows(expandTo(1), chain)
    expect([...expansion.toggled].sort()).toEqual(['items', 'items[1]', 'items[1].address'])
    expect(shape(flattenTree(doc, expansion))).toEqual([
      '0 (root) -',
      '1 meta +',
      '1 items -',
      '2 items[0] +',
      '2 items[1] -',
      '3 items[1].id',
      '3 items[1].tags',
      '3 items[1].address -',
      '4 items[1].address.city',
      '4 items[1].address.zip',
      '1 ok'
    ])
  })

  it('reopens rows that were closed by hand, at any level', () => {
    const { rows } = flattenTree(doc, expandTo(Infinity))
    const chain = ancestorsOf(rows, indexOfPath(rows, 'items[0].tags[1]'))
    const closed = {
      ...expandTo(Infinity),
      toggled: new Set(['items', 'items[0].tags', 'meta', ''])
    }
    const expansion = openRows(closed, chain)
    expect([...expansion.toggled]).toEqual(['meta'])
    const deep = expandBelow(expandTo(0), 'items')
    const shut = { ...deep, toggled: new Set(['items[0]']) }
    const open = openRows(shut, chain)
    expect([...open.toggled]).toEqual([''])
    expect(indexOfPath(flattenTree(doc, open).rows, 'items[0].tags[1]')).toBeGreaterThan(0)
    expect(closed.toggled.size).toBe(4)
  })

  it('has no ancestors for the root', () => {
    const { rows } = flattenTree(doc, expandTo(1))
    expect(ancestorsOf(rows, 0)).toEqual([])
  })
})

describe('startLevel', () => {
  it('opens a small document whole', () => {
    const level = startLevel(doc)
    const tree = flattenTree(doc, expandTo(level))
    expect(tree.rows).toHaveLength(20)
    expect(tree.rows.every((row) => row.count === 0 || row.open)).toBe(true)
  })

  it('opens only as deep as fits', () => {
    const list = Array.from({ length: 30 }, (_, index) => ({ id: index, tags: ['x', 'y', 'z'] }))
    expect(flattenTree({ list }, expandTo(Infinity)).rows).toHaveLength(182)
    expect(startLevel({ list })).toBe(4)
    expect(startLevel({ list }, 181)).toBe(3)
    expect(startLevel({ list }, 100)).toBe(3)
    expect(startLevel({ list }, 50)).toBe(2)
    expect(startLevel({ list }, 20)).toBe(1)
  })

  it('never goes below the root’s children', () => {
    const wide = Array.from({ length: 5000 }, (_, index) => index)
    expect(startLevel(wide)).toBe(1)
    expect(flattenTree(wide, expandTo(1)).rows).toHaveLength(5001)
  })

  it('handles plain values and empty lists', () => {
    for (const root of [1, 'x', null, [], {}]) {
      expect(flattenTree(root, expandTo(startLevel(root))).rows).toHaveLength(1)
    }
  })
})

describe('filterTree', () => {
  it('keeps matches and the rows that lead to them', () => {
    expect(shape(filterTree(doc, 'oslo'))).toEqual([
      '0 (root) -',
      '1 items -',
      '2 items[0] -',
      '3 items[0].address -',
      '4 items[0].address.city'
    ])
  })

  it('matches property names, whatever the case', () => {
    const result = filterTree(doc, 'CITY')
    expect(shape(result)).toEqual([
      '0 (root) -',
      '1 items -',
      '2 items[0] -',
      '3 items[0].address -',
      '4 items[0].address.city',
      '2 items[1] -',
      '3 items[1].address -',
      '4 items[1].address.city'
    ])
    expect(result.matches).toBe(2)
    expect(result.capped).toBe(false)
  })

  it('matches numbers, true, false, and null by their text', () => {
    expect(paths(filterTree(doc, '2'))).toEqual([
      '',
      'meta',
      'meta.count',
      'items',
      'items[1]',
      'items[1].id'
    ])
    expect(paths(filterTree(doc, 'true'))).toEqual(['', 'ok'])
    expect(paths(filterTree(doc, 'nul'))).toEqual([
      '',
      'items',
      'items[0]',
      'items[0].address',
      'items[0].address.zip'
    ])
    expect(paths(filterTree([1.5, -20, false], '.5'))).toEqual(['', '[0]'])
    expect(paths(filterTree([1.5, -20, false], '-2'))).toEqual(['', '[1]'])
    expect(paths(filterTree([1.5, -20, false], 'als'))).toEqual(['', '[2]'])
  })

  it('does not match list indexes or the look of a value', () => {
    expect(filterTree(['a', 'b', 'c'], '1').rows).toEqual([])
    expect(filterTree({ a: 'x' }, '"x"').rows).toEqual([])
    expect(filterTree({ a: 'say "hi"' }, '"hi"').matches).toBe(1)
  })

  it('shows a list that matched by name closed, with nothing else under it', () => {
    expect(shape(filterTree(doc, 'tags'))).toEqual([
      '0 (root) -',
      '1 items -',
      '2 items[0] -',
      '3 items[0].tags +',
      '2 items[1] -',
      '3 items[1].tags'
    ])
  })

  it('opens such a list whole when it is toggled', () => {
    const toggled = new Set(['items[0].tags'])
    expect(shape(filterTree(doc, 'tags', toggled))).toEqual([
      '0 (root) -',
      '1 items -',
      '2 items[0] -',
      '3 items[0].tags -',
      '4 items[0].tags[0]',
      '4 items[0].tags[1]',
      '2 items[1] -',
      '3 items[1].tags'
    ])
    expect(shape(filterTree(doc, 'meta', new Set(['meta'])))).toEqual([
      '0 (root) -',
      '1 meta -',
      '2 meta.count',
      '2 meta["first name"]'
    ])
    const nested = { group: { inner: { a: 1 }, b: 2 } }
    expect(shape(filterTree(nested, 'group', new Set(['group'])))).toEqual([
      '0 (root) -',
      '1 group -',
      '2 group.inner +',
      '2 group.b'
    ])
    expect(shape(filterTree(nested, 'group', new Set(['group', 'group.inner'])))).toEqual([
      '0 (root) -',
      '1 group -',
      '2 group.inner -',
      '3 group.inner.a',
      '2 group.b'
    ])
  })

  it('shows only the matches under a name that matched and also leads to matches', () => {
    expect(
      shape(filterTree({ address: { city: 'Oslo', address2: null, zip: 1 } }, 'address'))
    ).toEqual(['0 (root) -', '1 address -', '2 address.address2'])
  })

  it('closes a row that leads to matches when it is toggled', () => {
    expect(shape(filterTree(doc, 'city', new Set(['items[0]'])))).toEqual([
      '0 (root) -',
      '1 items -',
      '2 items[0] +',
      '2 items[1] -',
      '3 items[1].address -',
      '4 items[1].address.city'
    ])
    expect(shape(filterTree(doc, 'city', new Set([''])))).toEqual(['0 (root) +'])
  })

  it('is empty when nothing matches', () => {
    expect(filterTree(doc, 'zzz')).toEqual({ rows: [], capped: false, matches: 0 })
    expect(filterTree(42, '7')).toEqual({ rows: [], capped: false, matches: 0 })
  })

  it('matches a plain root value', () => {
    expect(shape(filterTree('hello', 'ELL'))).toEqual(['0 (root)'])
    expect(shape(filterTree(42, '4'))).toEqual(['0 (root)'])
  })

  it('stops at the cap, keeping whole paths', () => {
    const list = Array.from({ length: 100 }, (_, index) => ({ name: `row ${index}`, other: index }))
    const all = filterTree(list, 'row')
    expect(all.rows).toHaveLength(201)
    expect(all.matches).toBe(100)
    expect(all.capped).toBe(false)
    const cut = filterTree(list, 'row', new Set(), 11)
    expect(cut.capped).toBe(true)
    expect(paths(cut)).toEqual(paths(all).slice(0, 11))
    const odd = filterTree(list, 'row', new Set(), 12)
    expect(odd.capped).toBe(true)
    expect(paths(odd)).toEqual(paths(all).slice(0, 11))
    expect(filterTree(list, 'row', new Set(), 201).capped).toBe(false)
  })

  it('caps a toggled list that opens whole', () => {
    const root = { big: Array.from({ length: 100 }, (_, index) => index), z: 'big' }
    const cut = filterTree(root, 'big', new Set(['big']), 10)
    expect(cut.capped).toBe(true)
    expect(cut.rows).toHaveLength(10)
    expect(cut.rows[9].path).toBe('big[7]')
  })
})

describe('parentIndex and indexOfPath', () => {
  const { rows } = flattenTree(doc, expandTo(Infinity))

  it('finds the row that holds a row', () => {
    const parent = (path: string): string | null => {
      const at = parentIndex(rows, indexOfPath(rows, path))
      return at < 0 ? null : rows[at].path
    }
    expect(parent('')).toBeNull()
    expect(parent('meta')).toBe('')
    expect(parent('ok')).toBe('')
    expect(parent('items[1]')).toBe('items')
    expect(parent('items[1].address.zip')).toBe('items[1].address')
    expect(parent('items[0].tags[1]')).toBe('items[0].tags')
  })

  it('finds a row by its path', () => {
    expect(indexOfPath(rows, '')).toBe(0)
    expect(indexOfPath(rows, 'ok')).toBe(rows.length - 1)
    expect(indexOfPath(rows, 'nope')).toBe(-1)
  })
})

describe('labels', () => {
  it('names kinds', () => {
    expect([1, 'a', true, null, [], {}].map(kindOf)).toEqual([
      'number',
      'string',
      'boolean',
      'null',
      'array',
      'object'
    ])
  })

  it('shows keys bare when they are plain names', () => {
    expect(keyLabel(null)).toBe('(root)')
    expect(keyLabel(3)).toBe('3')
    expect(keyLabel('name')).toBe('name')
    expect(keyLabel('$id_2')).toBe('$id_2')
    expect(keyLabel('first name')).toBe('"first name"')
    expect(keyLabel('')).toBe('""')
    expect(keyLabel('3')).toBe('"3"')
    expect(keyLabel('a"b')).toBe('"a\\"b"')
    expect(keyLabel('k'.repeat(300))).toBe(`${'k'.repeat(200)}…`)
  })

  it('shows plain values as JSON', () => {
    expect(valueLabel('say "hi"\n')).toBe('"say \\"hi\\"\\n"')
    expect(valueLabel(1.5)).toBe('1.5')
    expect(valueLabel(1e21)).toBe('1e+21')
    expect(valueLabel(false)).toBe('false')
    expect(valueLabel(null)).toBe('null')
    expect(valueLabel('')).toBe('""')
  })

  it('cuts a long string short', () => {
    expect(valueLabel('abcdefgh', 3)).toBe('"abc"…')
    expect(valueLabel('abc', 3)).toBe('"abc"')
    expect(valueLabel('x'.repeat(2000))).toHaveLength(503)
  })

  it('counts children', () => {
    expect(countLabel('array', 12)).toBe('[12]')
    expect(countLabel('object', 3)).toBe('{3}')
    expect(countLabel('array', 0)).toBe('[0]')
  })

  it('previews lists and objects on one line', () => {
    expect(previewLabel(doc.items[0])).toBe('{ id: 1, tags: […], address: {…} }')
    expect(previewLabel(doc.meta)).toBe('{ count: 2, "first name": "Ada" }')
    expect(previewLabel([1, 'two', null, true, [], {}, [0], { a: 1 }])).toBe(
      '[1, "two", null, true, [], {}, […], {…}]'
    )
    expect(previewLabel([])).toBe('[]')
    expect(previewLabel({})).toBe('{}')
    expect(previewLabel('text')).toBe('"text"')
    expect(previewLabel({ note: 'x'.repeat(100) })).toBe(`{ note: "${'x'.repeat(24)}"… }`)
  })

  it('ends a long preview', () => {
    const list = Array.from({ length: 1000 }, (_, index) => index)
    expect(previewLabel(list, 20)).toBe('[0, 1, 2, 3, 4, 5, 6, …]')
    expect(previewLabel({ alpha: 1, beta: 2, gamma: 3 }, 10)).toBe('{ alpha: 1, … }')
    expect(previewLabel({ alpha: 1, beta: 2, gamma: 3 }, 11)).toBe('{ alpha: 1, beta: 2, … }')
    expect(previewLabel(list).length).toBeLessThan(100)
  })

  it('copies text for a string and JSON for the rest', () => {
    expect(copyText('say "hi"')).toBe('say "hi"')
    expect(copyText(12)).toBe('12')
    expect(copyText(true)).toBe('true')
    expect(copyText(null)).toBe('null')
    expect(copyText([1, { a: 'x' }])).toBe('[\n  1,\n  {\n    "a": "x"\n  }\n]')
    expect(copyText({})).toBe('{}')
  })

  it('finds where a query shows in a label', () => {
    expect(matchRange('"Hello World"', 'WOR')).toEqual([7, 10])
    expect(matchRange('address', 'add')).toEqual([0, 3])
    expect(matchRange('address', 'x')).toBeNull()
    expect(matchRange('address', '')).toBeNull()
    expect(matchRange('İstanbul', 'tan')).toBeNull()
  })
})

const sourceAccess = typeof (JSON as { rawJSON?: unknown }).rawJSON === 'function'

describe.runIf(sourceAccess)('numbers a double cannot hold', () => {
  const text =
    '{"id": 12345678901234567890, "pi": 3.14159265358979323846264, "zero": -0, "n": 7,' +
    ' "list": [9007199254740993, {"x": -12345678901234567890}]}'
  const { value } = parseJsonExact(text)
  const { rows } = flattenTree(value, expandTo(Infinity))
  const at = (path: string): (typeof rows)[number] => rows[indexOfPath(rows, path)]

  it('are number rows, not objects', () => {
    expect(rows.map((row) => `${row.path}:${row.kind}:${row.count}`)).toEqual([
      ':object:5',
      'id:number:0',
      'pi:number:0',
      'zero:number:0',
      'n:number:0',
      'list:array:2',
      'list[0]:number:0',
      'list[1]:object:1',
      'list[1].x:number:0'
    ])
  })

  it('show and copy the digits that were written', () => {
    expect(valueLabel(at('id').value)).toBe('12345678901234567890')
    expect(valueLabel(at('pi').value)).toBe('3.14159265358979323846264')
    expect(valueLabel(at('zero').value)).toBe('-0')
    expect(valueLabel(at('n').value)).toBe('7')
    expect(copyText(at('id').value)).toBe('12345678901234567890')
    expect(copyText(at('list').value)).toBe(
      '[\n  9007199254740993,\n  {\n    "x": -12345678901234567890\n  }\n]'
    )
    expect(previewLabel(value)).toBe(
      '{ id: 12345678901234567890, pi: 3.14159265358979323846264, zero: -0, n: 7, list: […] }'
    )
  })

  it('match a filter by those digits', () => {
    expect(paths(filterTree(value, '4567890'))).toEqual(['', 'id', 'list', 'list[1]', 'list[1].x'])
    expect(paths(filterTree(value, '993'))).toEqual(['', 'list', 'list[0]'])
    expect(paths(filterTree(value, '-0'))).toEqual(['', 'zero'])
  })
})
