import type { SavedPageType } from '../api'
import { serializeCsv } from '../csv'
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
import { $Table, cellString } from './table'

/** Hands a page to the host to save next to the running script. Throws when it is refused. */
export type SavePage = (type: SavedPageType, title: unknown, content: string) => void

/** A table as CSV text, header row first, ending in a newline. */
export function tableCsv(table: $Table): string {
  const columns = table.columns
  if (columns.length === 0) return ''
  const grid = [
    columns,
    ...table.rows.map((row) => columns.map((column) => cellString(row[column])))
  ]
  return `${serializeCsv(grid)}\n`
}

/** CSV text for what `$csv.save` takes: a table, anything `$Table.from` reads, or CSV text as is. */
export function csvContent(data: unknown): string {
  return typeof data === 'string' ? data : tableCsv($Table.from(data))
}

function jsonReplacer(_key: string, value: unknown): unknown {
  if (typeof value === 'bigint') {
    const number = Number(value)
    return Number.isSafeInteger(number) ? number : String(value)
  }
  if (value instanceof Map) return Object.fromEntries(value)
  if (value instanceof Set) return [...value]
  return value
}

/**
 * A value as JSON text. Tables are written as their rows, `$Date`s as ISO text, a Map as an
 * object, and a Set as a list. Throws for a value JSON cannot hold.
 */
export function jsonContent(value: unknown, indent: number | string = 2): string {
  let text: string | undefined
  try {
    text = JSON.stringify(value, jsonReplacer, indent)
  } catch (cause) {
    const why = cause instanceof Error ? cause.message : String(cause)
    throw new Error(`This value cannot be written as JSON (${why})`)
  }
  if (text === undefined) {
    throw new Error('There is nothing to write as JSON. Pass a list, an object, or a table.')
  }
  return text
}

/** The methods on `$csv`. */
export function csvStatics(save: SavePage): {
  save: (name: unknown, data: unknown) => $Table
  parse: (text: unknown) => $Table
  stringify: (data: unknown) => string
} {
  return {
    save(name, data) {
      if (data === undefined) {
        throw new Error('$csv.save takes a name and the data, like $csv.save("summary", table)')
      }
      const content = csvContent(data)
      save('csv', name, content)
      return $Table.fromCsv(content)
    },
    parse(text) {
      if (typeof text !== 'string') throw new Error('$csv.parse takes CSV text')
      return $Table.fromCsv(text)
    },
    stringify(data) {
      if (data === undefined) throw new Error('$csv.stringify takes a table, a list, or an object')
      return typeof data === 'string' ? data : tableCsv($Table.from(data))
    }
  }
}

/** The methods on `$json`. */
export function jsonStatics(save: SavePage): {
  save: (name: unknown, value: unknown) => unknown
  parse: (text: unknown) => unknown
  stringify: (value: unknown, indent?: number | string) => string
  toTable: (value: unknown) => $Table
  get: (value: unknown, path: unknown, fallback?: unknown) => unknown
  set: (value: unknown, path: unknown, next: unknown) => unknown
  pick: (value: unknown, ...keys: unknown[]) => Record<string, unknown>
  omit: (value: unknown, ...keys: unknown[]) => Record<string, unknown>
  merge: (...values: unknown[]) => unknown
  clone: <T>(value: T) => T
  equal: (a: unknown, b: unknown) => boolean
  diff: (a: unknown, b: unknown) => unknown[]
  flatten: (value: unknown) => Record<string, unknown>
  unflatten: (value: unknown) => unknown
  sortKeys: (value: unknown) => unknown
  paths: (value: unknown) => string[]
} {
  return {
    save(name, value) {
      if (value === undefined) {
        throw new Error('$json.save takes a name and a value, like $json.save("summary", rows)')
      }
      const content = `${jsonContent(value)}\n`
      save('json', name, content)
      return JSON.parse(content) as unknown
    },
    parse: parseJsonLoose,
    stringify: (value, indent = 2) => jsonContent(value, indent),
    toTable: (value) => $Table.fromJson(value),
    get: getPath,
    set: setPath,
    pick: (value, ...keys) => pick(value, keys),
    omit: (value, ...keys) => omit(value, keys),
    merge: deepMerge,
    clone,
    equal: deepEqual,
    diff: (a, b) => jsonDiff(a, b),
    flatten,
    unflatten,
    sortKeys,
    paths: leafPaths
  }
}
