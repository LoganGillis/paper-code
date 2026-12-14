import { beforeAll, describe, expect, it } from 'vitest'
import { buildPrelude } from '../../../../main/sandbox/build-prelude'
import { runInSandbox } from '../../../../main/sandbox/host'
import { makePage } from '../../../../shared/test-fixtures'
import { NATIVE_GLOBALS, NATIVE_MEMBERS, NATIVE_STATICS, type NativeMember } from './native-docs'

/** A sandbox expression giving one value of each documented receiver type. */
const SAMPLES: Record<string, string> = {
  string: '"text"',
  number: '1.5',
  boolean: 'true',
  array: '[1, 2]',
  object: '({ a: 1 })',
  date: 'new Date(0)',
  promise: 'Promise.resolve(1)',
  map: 'new Map([["a", 1]])',
  set: 'new Set([1])',
  regexp: '/a/g',
  function: '(function named(a) { return a })'
}

/** Present in the engine, left out of the docs on purpose: legacy, duplicate or too obscure. */
const UNDOCUMENTED: Record<string, string[]> = {
  'Array.prototype': ['constructor', 'toLocaleString'],
  'String.prototype': [
    'anchor',
    'big',
    'blink',
    'bold',
    'constructor',
    'fixed',
    'fontcolor',
    'fontsize',
    'italics',
    'link',
    'small',
    'strike',
    'sub',
    'substr',
    'sup',
    'toLocaleLowerCase',
    'toLocaleUpperCase',
    'trimLeft',
    'trimRight',
    'valueOf'
  ],
  Math: ['clz32', 'f16round', 'fround', 'imul'],
  JSON: [],
  Object: [
    'defineProperties',
    'getOwnPropertyDescriptors',
    'getOwnPropertySymbols',
    'isExtensible',
    'preventExtensions'
  ]
}

const TABLES: [string, NativeMember[]][] = [
  ['globals', NATIVE_GLOBALS],
  ...Object.entries(NATIVE_MEMBERS).map(([type, list]): [string, NativeMember[]] => [type, list]),
  ...Object.entries(NATIVE_STATICS).map(([name, list]): [string, NativeMember[]] => [name, list])
]

const brief = (list: NativeMember[]): [string, string][] => list.map((m) => [m.label, m.kind])
const labels = (list: NativeMember[] = []): string[] => list.map((m) => m.label)

const input = {
  globals: brief(NATIVE_GLOBALS),
  statics: Object.entries(NATIVE_STATICS).map(([name, list]) => [name, brief(list)]),
  members: Object.entries(NATIVE_MEMBERS).map(([type, list]) => [type, brief(list)]),
  documented: {
    'Array.prototype': labels(NATIVE_MEMBERS.array),
    'String.prototype': labels(NATIVE_MEMBERS.string),
    Math: labels(NATIVE_STATICS.Math),
    JSON: labels(NATIVE_STATICS.JSON),
    Object: labels(NATIVE_STATICS.Object)
  }
}

const SOURCE = `
const input = ${JSON.stringify(input)}
const samples = { ${Object.entries(SAMPLES)
  .map(([type, expression]) => `${JSON.stringify(type)}: ${expression}`)
  .join(', ')} }
const failures = []
function check(where, owner, entries) {
  for (const [label, kind] of entries) {
    if (!(label in Object(owner))) {
      failures.push(where + '.' + label + ' is missing')
      continue
    }
    const isFunction = typeof owner[label] === 'function'
    if (isFunction !== (kind === 'method')) {
      failures.push(where + '.' + label + ' is documented as a ' + kind + ' but is a ' + typeof owner[label])
    }
  }
}
check('globalThis', globalThis, input.globals)
for (const [name, entries] of input.statics) {
  if (name in globalThis) check(name, globalThis[name], entries)
  else failures.push(name + ' is missing')
}
for (const [type, entries] of input.members) {
  if (type in samples) check(type, samples[type], entries)
  else failures.push('no sample value for ' + type)
}
const targets = {
  'Array.prototype': Array.prototype,
  'String.prototype': String.prototype,
  Math,
  JSON,
  Object
}
const undocumented = {}
for (const [name, owner] of Object.entries(targets)) {
  undocumented[name] = Object.getOwnPropertyNames(owner)
    .filter((key) => typeof owner[key] === 'function' && !input.documented[name].includes(key))
    .sort()
}
JSON.stringify({ failures, undocumented })
`

describe('native docs', () => {
  let failures: string[] = []
  let undocumented: Record<string, string[]> = {}

  beforeAll(async () => {
    const page = makePage({ id: 'script', title: 'script', spaceId: 'ws', type: 'javascript' })
    const run = await runInSandbox(
      {
        language: 'javascript',
        source: SOURCE,
        context: { page, pages: [], spaces: [{ id: 'ws', name: 'Workshop' }], folders: [] }
      },
      (await buildPrelude()).code
    )
    expect(run.error).toBeUndefined()
    ;({ failures, undocumented } = JSON.parse(run.result ?? '{}'))
  })

  it('documents only what the sandbox engine has, with the right kind', () => {
    expect(failures).toEqual([])
  })

  it('documents every engine function on the core objects, bar the allow-list', () => {
    expect(undocumented).toEqual(UNDOCUMENTED)
  })

  it('leaves the app helpers and module plumbing out of the globals', () => {
    const stray = labels(NATIVE_GLOBALS).filter(
      (label) => label.startsWith('$') || ['require', 'module', 'exports'].includes(label)
    )
    expect(stray).toEqual([])
  })

  it('has no duplicate labels within a table', () => {
    const duplicates = TABLES.flatMap(([name, list]) =>
      labels(list)
        .filter((label, index, all) => all.indexOf(label) !== index)
        .map((label) => `${name}.${label}`)
    )
    expect(duplicates).toEqual([])
  })

  it('gives every entry a signature, a description and a well-formed snippet', () => {
    const bad = TABLES.flatMap(([name, list]) =>
      list
        .filter(
          (m) =>
            !m.label ||
            !m.detail.trim() ||
            !m.info.trim() ||
            (m.kind === 'method' && !m.detail.startsWith('(')) ||
            (m.kind === 'property' && m.detail.startsWith('(')) ||
            (m.snippet !== undefined && !m.snippet.startsWith(`${m.label}(`)) ||
            (m.snippet !== undefined && m.kind !== 'method')
        )
        .map((m) => `${name}.${m.label}`)
    )
    expect(bad).toEqual([])
  })
})
