import type { NativeType } from './native-docs'

export type Literal = string | number | boolean

export type ColumnKind = 'number' | 'string' | 'boolean' | 'date' | 'empty' | 'mixed' | 'unknown'

export type Column = {
  name: string
  kind: ColumnKind
  /** Distinct non-blank values in first-seen order, capped. */
  values?: Literal[]
  /** True when the column has more distinct values than `values` lists. */
  more?: boolean
  /** True when some cells are empty. */
  blanks?: boolean
  /** The value's shape when it is not a plain cell (a computed column). */
  shape?: Shape
}

export type TableInfo = {
  columns: Column[]
  /** False when the column list may be incomplete or wrong; nothing is then reported missing. */
  exact: boolean
  rows?: number
  /** True when `rows` is a lower bound. */
  rowsMore?: boolean
  /** Title of the page the table was loaded from. */
  page?: string
}

export type FunctionShape = {
  t: 'function'
  /** Parameters as written, e.g. `row`, `n = 5`, `...rest`. */
  params: string[]
  returns: Shape
  name?: string
  info?: string
  /** A `$` helper with methods of its own, like `$csv.save`: the helper's name. */
  statics?: string
}

export type Shape =
  | { t: 'unknown' }
  | { t: 'string'; values?: string[] }
  | { t: 'number'; values?: number[] }
  | { t: 'boolean' }
  | { t: 'null' }
  | { t: 'undefined' }
  | { t: 'array'; item: Shape; tuple?: Shape[]; length?: number }
  | { t: 'object'; props: Map<string, Shape>; more?: boolean }
  | ({ t: 'table' } & TableInfo)
  | { t: 'row'; columns: Column[]; exact: boolean }
  | { t: 'grouped'; keys: string[]; columns: Column[]; exact: boolean }
  | { t: 'date' }
  | { t: 'nativeDate' }
  | { t: 'regexp' }
  | { t: 'map' }
  | { t: 'set'; item: Shape }
  | { t: 'promise'; value: Shape }
  | FunctionShape
  | { t: 'secrets' }
  /** A global with static members: `Math`, `JSON`, `Object`, `console`, `$Table`, … */
  | { t: 'namespace'; name: string }

export const UNKNOWN: Shape = { t: 'unknown' }
export const STRING: Shape = { t: 'string' }
export const NUMBER: Shape = { t: 'number' }
export const BOOLEAN: Shape = { t: 'boolean' }
export const NULL: Shape = { t: 'null' }
export const UNDEFINED: Shape = { t: 'undefined' }
export const DATE: Shape = { t: 'date' }

export function arrayOf(item: Shape, tuple?: Shape[]): Shape {
  return tuple ? { t: 'array', item, tuple } : { t: 'array', item }
}

export function objectOf(props: Record<string, Shape> | Map<string, Shape>): Shape {
  return { t: 'object', props: props instanceof Map ? props : new Map(Object.entries(props)) }
}

export function tupleOf(items: Shape[]): Shape {
  return { t: 'array', item: items.reduce(merge, items[0] ?? UNKNOWN), tuple: items }
}

export function isIdent(name: string): boolean {
  return /^[A-Za-z_$][\w$]*$/.test(name)
}

const DATE_LIKE =
  /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/

export function isDateLike(text: string): boolean {
  return DATE_LIKE.test(text.trim())
}

/** What a cell of this column is at run time. Dates in a CSV are still text. */
export function columnShape(column: Column): Shape {
  if (column.shape) return column.shape
  switch (column.kind) {
    case 'number':
      return column.values ? { t: 'number', values: column.values as number[] } : NUMBER
    case 'boolean':
      return BOOLEAN
    case 'string':
    case 'date':
    case 'empty':
      return column.values ? { t: 'string', values: column.values as string[] } : STRING
    default:
      return UNKNOWN
  }
}

function kindOf(shape: Shape): ColumnKind {
  if (shape.t === 'number' || shape.t === 'boolean' || shape.t === 'string') return shape.t
  return 'unknown'
}

/** A column holding values of `shape`. */
export function columnOf(name: string, shape: Shape): Column {
  const kind = kindOf(shape)
  const values = shape.t === 'string' || shape.t === 'number' ? shape.values : undefined
  if (kind !== 'unknown') return values ? { name, kind, values } : { name, kind }
  return shape.t === 'unknown' ? { name, kind } : { name, kind, shape }
}

/** The columns a row-like value has, or null when it is not row-like. */
export function columnsOf(shape: Shape): { columns: Column[]; exact: boolean } | null {
  if (shape.t === 'row' || shape.t === 'table') {
    return { columns: shape.columns, exact: shape.exact }
  }
  if (shape.t === 'object') {
    return {
      columns: [...shape.props].map(([name, value]) => columnOf(name, value)),
      exact: !shape.more
    }
  }
  return null
}

export function uniqueColumns(columns: Column[]): Column[] {
  const seen = new Map<string, Column>()
  for (const column of columns) if (!seen.has(column.name)) seen.set(column.name, column)
  return [...seen.values()]
}

const MAX_VALUES = 40

function mergeValues<T>(a: T[] | undefined, b: T[] | undefined): T[] | undefined {
  if (!a || !b) return undefined
  const out = [...new Set([...a, ...b])]
  return out.length > MAX_VALUES ? undefined : out
}

/** The columns of rows that come from either list: same-named columns pool what they hold. */
export function mergeColumns(a: Column[], b: Column[]): Column[] {
  const out = new Map<string, Column>()
  for (const column of a) out.set(column.name, column)
  for (const column of b) {
    const before = out.get(column.name)
    if (!before) {
      out.set(column.name, column)
      continue
    }
    if (before.kind !== column.kind || before.shape || column.shape) {
      out.set(column.name, { name: column.name, kind: 'mixed' })
      continue
    }
    const values = mergeValues(before.values, column.values)
    out.set(column.name, {
      name: column.name,
      kind: column.kind,
      ...(values ? { values } : {}),
      ...(before.more || column.more || (!values && (before.values || column.values))
        ? { more: true }
        : {}),
      ...(before.blanks || column.blanks ? { blanks: true } : {})
    })
  }
  return [...out.values()]
}

/** The shape of a value that is either `a` or `b`. Null and undefined give way to the other. */
export function merge(a: Shape, b: Shape): Shape {
  if (a === b) return a
  if (a.t === 'null' || a.t === 'undefined') return b
  if (b.t === 'null' || b.t === 'undefined') return a
  if (a.t === 'unknown' || b.t === 'unknown') return UNKNOWN
  if (a.t !== b.t) return UNKNOWN
  switch (a.t) {
    case 'string':
      return { t: 'string', values: mergeValues(a.values, (b as typeof a).values) }
    case 'number':
      return { t: 'number', values: mergeValues(a.values, (b as typeof a).values) }
    case 'array':
      return { t: 'array', item: merge(a.item, (b as typeof a).item) }
    case 'object': {
      const other = b as typeof a
      const props = new Map(a.props)
      for (const [key, value] of other.props) {
        const before = props.get(key)
        props.set(key, before ? merge(before, value) : value)
      }
      return { t: 'object', props, more: a.more || other.more }
    }
    case 'table': {
      const other = b as typeof a
      return {
        t: 'table',
        columns: mergeColumns(a.columns, other.columns),
        exact: a.exact && other.exact && sameNames(a.columns, other.columns)
      }
    }
    case 'row': {
      const other = b as typeof a
      return {
        t: 'row',
        columns: mergeColumns(a.columns, other.columns),
        exact: a.exact && other.exact && sameNames(a.columns, other.columns)
      }
    }
    case 'promise':
      return { t: 'promise', value: merge(a.value, (b as typeof a).value) }
    case 'set':
      return { t: 'set', item: merge(a.item, (b as typeof a).item) }
    case 'namespace':
      return a.name === (b as typeof a).name ? a : UNKNOWN
    case 'function':
    case 'grouped':
      return a
    default:
      return a
  }
}

function sameNames(a: Column[], b: Column[]): boolean {
  return a.length === b.length && a.every((column, index) => column.name === b[index].name)
}

/** The receiver type that plain-JavaScript member docs are listed under. */
export function nativeType(shape: Shape): NativeType {
  switch (shape.t) {
    case 'string':
    case 'number':
    case 'boolean':
    case 'array':
    case 'promise':
    case 'map':
    case 'set':
    case 'regexp':
    case 'function':
      return shape.t
    case 'object':
    case 'row':
      return 'object'
    case 'nativeDate':
      return 'date'
    default:
      return 'unknown'
  }
}

const KIND_WORD: Record<ColumnKind, string> = {
  number: 'number',
  string: 'text',
  boolean: 'true/false',
  date: 'date text',
  empty: 'empty',
  mixed: 'mixed',
  unknown: 'any'
}

export function kindWord(column: Column): string {
  if (column.shape) return describe(column.shape, 1)
  return KIND_WORD[column.kind]
}

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

export function literalText(value: Literal): string {
  return typeof value === 'string' ? JSON.stringify(value) : String(value)
}

/** `1,234` without Intl, which the renderer has but shared code may not. */
export function countText(count: number): string {
  return String(count).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

export function rowsText(info: { rows?: number; rowsMore?: boolean }): string {
  if (info.rows === undefined) return ''
  return `${countText(info.rows)}${info.rowsMore ? '+' : ''} ${info.rows === 1 ? 'row' : 'rows'}`
}

function keyText(name: string): string {
  return isIdent(name) ? name : JSON.stringify(name)
}

/** A short, one-line type for lists and hovers. */
export function describe(shape: Shape, depth = 2): string {
  switch (shape.t) {
    case 'unknown':
      return 'any'
    case 'string':
    case 'number':
    case 'boolean':
    case 'null':
    case 'undefined':
      return shape.t
    case 'array':
      if (shape.tuple && shape.tuple.length <= 4) {
        return `[${shape.tuple.map((item) => describe(item, depth - 1)).join(', ')}]`
      }
      return `${describe(shape.item, depth)}[]`
    case 'object': {
      if (depth <= 0) return '{…}'
      const keys = [...shape.props.keys()]
      const shown = keys
        .slice(0, 4)
        .map((key) => `${keyText(key)}: ${describe(shape.props.get(key) ?? UNKNOWN, depth - 1)}`)
      if (keys.length > 4 || shape.more) shown.push('…')
      return shown.length === 0 ? '{}' : clip(`{ ${shown.join(', ')} }`, 90)
    }
    case 'table': {
      const rows =
        shape.rows === undefined ? '' : `${countText(shape.rows)}${shape.rowsMore ? '+' : ''} × `
      return shape.columns.length > 0 || shape.exact
        ? `$Table(${rows}${shape.columns.length}${shape.exact ? '' : '+'})`
        : '$Table'
    }
    case 'row':
      if (depth <= 0 || shape.columns.length === 0) return 'row'
      return clip(
        `{ ${shape.columns
          .slice(0, 4)
          .map((column) => keyText(column.name))
          .join(', ')}${shape.columns.length > 4 ? ', …' : ''} }`,
        90
      )
    case 'grouped':
      return `$Grouped(${shape.keys.join(', ')})`
    case 'date':
      return '$Date'
    case 'nativeDate':
      return 'Date'
    case 'regexp':
      return 'RegExp'
    case 'map':
      return 'Map'
    case 'set':
      return `Set<${describe(shape.item, depth - 1)}>`
    case 'promise':
      return `Promise<${describe(shape.value, depth)}>`
    case 'function':
      return `(${shape.params.join(', ')}) → ${describe(shape.returns, depth - 1)}`
    case 'secrets':
      return '$secrets'
    case 'namespace':
      return shape.name
  }
}

/** Edit distance where swapping two neighbours counts once. */
function distance(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1
  let before: number[] = []
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index)
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i]
    for (let j = 1; j <= b.length; j += 1) {
      const swap = previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      let best = Math.min(previous[j] + 1, current[j - 1] + 1, swap)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        best = Math.min(best, before[j - 2] + 1)
      }
      current.push(best)
    }
    before = previous
    previous = current
  }
  return previous[b.length]
}

/** The candidate a typo most likely meant, or null when none is close. */
export function closest(name: string, candidates: readonly string[]): string | null {
  const wanted = name.trim().toLowerCase()
  if (!wanted) return null
  const loose = (text: string): string => text.toLowerCase().replace(/[\s_-]+/g, '')
  let best: string | null = null
  let bestScore = Infinity
  for (const candidate of candidates) {
    const lower = candidate.toLowerCase()
    if (lower === wanted || loose(candidate) === loose(wanted)) return candidate
    const limit = Math.max(1, Math.min(3, Math.floor(Math.max(wanted.length, lower.length) / 3)))
    const score = distance(wanted, lower, limit)
    if (score <= limit && score < bestScore) {
      best = candidate
      bestScore = score
    }
  }
  return best
}
