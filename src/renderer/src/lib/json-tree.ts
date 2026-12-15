import { appendPath, isRawJson } from '@shared/json-text'

export type JsonKind = 'object' | 'array' | 'string' | 'number' | 'boolean' | 'null'

/** One visible line of the tree. */
export type TreeRow = {
  /** JS accessor from the root (`items[3].city`), empty for the root. No two rows share one. */
  path: string
  depth: number
  /** A property name, a list index, or null for the root. */
  key: string | number | null
  value: unknown
  kind: JsonKind
  /** How many children a list or an object has. */
  count: number
  open: boolean
}

/** Which lists and objects are open. */
export type TreeExpansion = {
  /** Those above this depth start open; the root is depth 0. Infinity opens everything. */
  level: number
  /** Paths whose open state is the reverse of where they start. */
  toggled: ReadonlySet<string>
  /** Paths that start open together with everything below them. */
  deep: ReadonlySet<string>
}

export type TreeRows = {
  rows: TreeRow[]
  /** True when the row cap cut the list short. */
  capped: boolean
}

export type FilteredRows = TreeRows & {
  /** How many keys and values matched before the walk ended. */
  matches: number
}

/** The most rows a tree lists. Past this, expanding everything shows the first part only. */
export const ROW_CAP = 300_000

/** The most rows a filter lists. */
export const FILTER_CAP = 50_000

const NONE: ReadonlySet<string> = new Set()

const NAME = /^[A-Za-z_$][\w$]*$/

export function kindOf(value: unknown): JsonKind {
  if (value === null || value === undefined) return 'null'
  if (typeof value === 'string') return 'string'
  if (typeof value === 'number') return 'number'
  if (typeof value === 'boolean') return 'boolean'
  if (Array.isArray(value)) return 'array'
  return isRawJson(value) ? 'number' : 'object'
}

/** Everything above `level` open, and nothing toggled. 1 shows just the root's children. */
export function expandTo(level: number): TreeExpansion {
  return { level, toggled: NONE, deep: NONE }
}

/** True when `path` is `ancestor` or sits below it. */
function isWithin(path: string, ancestor: string): boolean {
  if (ancestor === '' || path === ancestor) return true
  if (!path.startsWith(ancestor)) return false
  const next = path[ancestor.length]
  return next === '.' || next === '['
}

function withinAny(path: string, ancestors: ReadonlySet<string>): boolean {
  for (const ancestor of ancestors) if (isWithin(path, ancestor)) return true
  return false
}

type Frame = {
  /** The list or object whose children are being listed. */
  value: unknown
  /** An object's keys; null for a list. */
  keys: string[] | null
  count: number
  next: number
  path: string
  depth: number
  /** Everything below is open unless toggled. */
  forced: boolean
}

function frameOf(row: TreeRow, forced: boolean): Frame {
  return {
    value: row.value,
    keys: row.kind === 'object' ? Object.keys(row.value as object) : null,
    count: row.count,
    next: 0,
    path: row.path,
    depth: row.depth,
    forced
  }
}

/**
 * Adds the visible rows below an open `parent`, in document order. Stops at `cap` rows and
 * returns true when that left some out.
 */
function appendBelow(
  rows: TreeRow[],
  parent: TreeRow,
  expansion: TreeExpansion,
  cap: number,
  forced: boolean
): boolean {
  const { level, toggled, deep } = expansion
  const hasToggled = toggled.size > 0
  const hasDeep = deep.size > 0
  const stack: Frame[] = [frameOf(parent, forced)]
  while (stack.length > 0) {
    const frame = stack[stack.length - 1]
    if (frame.next >= frame.count) {
      stack.pop()
      continue
    }
    if (rows.length >= cap) return true
    const at = frame.next
    frame.next = at + 1
    const key = frame.keys ? frame.keys[at] : at
    const value: unknown = (frame.value as Record<string | number, unknown>)[key]
    const path = appendPath(frame.path, key)
    const depth = frame.depth + 1
    const kind = kindOf(value)
    let count = 0
    let open = false
    if (kind === 'array' || kind === 'object') {
      const keys = kind === 'object' ? Object.keys(value as object) : null
      count = keys ? keys.length : (value as unknown[]).length
      if (count > 0) {
        const below = frame.forced || (hasDeep && deep.has(path))
        open = (below || depth < level) !== (hasToggled && toggled.has(path))
        if (open) stack.push({ value, keys, count, next: 0, path, depth, forced: below })
      }
    }
    rows.push({ path, depth, key, value, kind, count, open })
  }
  return false
}

function childCount(value: unknown, kind: JsonKind): number {
  if (kind === 'array') return (value as unknown[]).length
  return kind === 'object' ? Object.keys(value as object).length : 0
}

/**
 * The rows of a parsed JSON value: the root, then whatever is below each open list or object.
 * Only open ones are walked, so a huge document costs what it shows.
 */
export function flattenTree(root: unknown, expansion: TreeExpansion, cap = ROW_CAP): TreeRows {
  const kind = kindOf(root)
  const count = childCount(root, kind)
  const forced = expansion.deep.has('')
  const open = count > 0 && (forced || expansion.level > 0) !== expansion.toggled.has('')
  const row: TreeRow = { path: '', depth: 0, key: null, value: root, kind, count, open }
  const rows = [row]
  const capped = open ? appendBelow(rows, row, expansion, cap, forced) : false
  return { rows, capped }
}

/**
 * The deepest level that keeps the list within `limit` rows, so a small document starts fully
 * open and a big one starts as an outline. Never less than 1.
 */
export function startLevel(root: unknown, limit = 200): number {
  let level = 1
  for (;;) {
    const { rows, capped } = flattenTree(root, expandTo(level + 1), limit + 1)
    if (capped || rows.length > limit) return level
    level += 1
    if (!rows.some((row) => row.count > 0 && !row.open)) return level
  }
}

/**
 * Opens or closes the row at `index`, changing only its part of the list. Rows below a closed
 * row keep their own state for when it opens again.
 */
export function toggleRow(
  root: unknown,
  tree: TreeRows,
  index: number,
  expansion: TreeExpansion,
  cap = ROW_CAP
): { tree: TreeRows; expansion: TreeExpansion } {
  const row = tree.rows[index]
  if (!row || row.count === 0) return { tree, expansion }
  const toggled = new Set(expansion.toggled)
  if (!toggled.delete(row.path)) toggled.add(row.path)
  const next: TreeExpansion = { level: expansion.level, toggled, deep: expansion.deep }
  // A capped list has no room to patch: what was cut off may now fit.
  if (tree.capped) return { tree: flattenTree(root, next, cap), expansion: next }
  const { rows } = tree
  if (row.open) {
    let end = index + 1
    while (end < rows.length && rows[end].depth > row.depth) end += 1
    const closed: TreeRow = { ...row, open: false }
    return {
      tree: { rows: rows.slice(0, index).concat([closed], rows.slice(end)), capped: false },
      expansion: next
    }
  }
  const opened: TreeRow = { ...row, open: true }
  const below: TreeRow[] = []
  const full = appendBelow(below, opened, next, cap - rows.length, withinAny(row.path, next.deep))
  if (full) return { tree: flattenTree(root, next, cap), expansion: next }
  return {
    tree: {
      rows: rows.slice(0, index).concat([opened], below, rows.slice(index + 1)),
      capped: false
    },
    expansion: next
  }
}

/** Opens `path` and everything below it, forgetting what was toggled there. */
export function expandBelow(expansion: TreeExpansion, path: string): TreeExpansion {
  const outside = (entry: string): boolean => !isWithin(entry, path)
  return {
    level: expansion.level,
    toggled: new Set([...expansion.toggled].filter(outside)),
    deep: new Set([...expansion.deep].filter(outside)).add(path)
  }
}

/** `expansion` with each of `rows` open: give it a row's ancestors to bring that row into view. */
export function openRows(expansion: TreeExpansion, rows: readonly TreeRow[]): TreeExpansion {
  const toggled = new Set(expansion.toggled)
  for (const row of rows) {
    if (row.count === 0) continue
    const startsOpen = row.depth < expansion.level || withinAny(row.path, expansion.deep)
    if (startsOpen) toggled.delete(row.path)
    else toggled.add(row.path)
  }
  return { level: expansion.level, toggled, deep: expansion.deep }
}

type Matcher = (key: string | number | null, value: unknown, kind: JsonKind) => boolean

/** Matches a property name or a plain value that contains `query`, whatever the case. */
function matcher(query: string): Matcher {
  const needle = query.toLowerCase()
  const number = /^[\d.e+-]+$/.test(needle)
  const words: Record<string, boolean> = {
    true: 'true'.includes(needle),
    false: 'false'.includes(needle),
    null: 'null'.includes(needle)
  }
  const keys = new Map<string, boolean>()
  const has = (text: string): boolean => text.toLowerCase().includes(needle)
  return (key, value, kind) => {
    if (typeof key === 'string') {
      let hit = keys.get(key)
      if (hit === undefined) {
        hit = has(key)
        keys.set(key, hit)
      }
      if (hit) return true
    }
    if (kind === 'string') return has(value as string)
    if (kind === 'number') return number && has(isRawJson(value) ? value.rawJSON : String(value))
    if (kind === 'boolean' || kind === 'null') return words[String(value ?? null)]
    return false
  }
}

type FilterFrame = Frame & {
  /** Where this container's own row is. */
  at: number
  /** Its own key matched. */
  self: boolean
}

/**
 * The rows that match `query`, each under its ancestors. A list or object that only leads to
 * matches shows just those; one that matched by its own name starts closed and opens whole.
 * `toggled` flips rows the way it does in {@link flattenTree}.
 */
export function filterTree(
  root: unknown,
  query: string,
  toggled: ReadonlySet<string> = NONE,
  cap = FILTER_CAP
): FilteredRows {
  const matches = matcher(query)
  const whole: TreeExpansion = { level: 0, toggled, deep: NONE }
  const rows: TreeRow[] = []
  const stack: FilterFrame[] = []
  let found = 0
  let capped = false

  const visit = (
    key: string | number | null,
    value: unknown,
    path: string,
    depth: number
  ): void => {
    const kind = kindOf(value)
    const self = matches(key, value, kind)
    if (self) found += 1
    const keys = kind === 'object' ? Object.keys(value as object) : null
    const count = keys ? keys.length : kind === 'array' ? (value as unknown[]).length : 0
    if (count === 0 && !self) return
    if (rows.length >= cap) {
      capped = true
      return
    }
    const at = rows.length
    rows.push({ path, depth, key, value, kind, count, open: count > 0 })
    if (count > 0) stack.push({ value, keys, count, next: 0, path, depth, forced: false, at, self })
  }

  visit(null, root, '', 0)
  while (stack.length > 0) {
    const frame = stack[stack.length - 1]
    if (!capped && frame.next < frame.count) {
      const index = frame.next
      frame.next = index + 1
      const key = frame.keys ? frame.keys[index] : index
      const value: unknown = (frame.value as Record<string | number, unknown>)[key]
      visit(key, value, appendPath(frame.path, key), frame.depth + 1)
      continue
    }
    stack.pop()
    const row = rows[frame.at]
    const flipped = toggled.has(frame.path)
    if (rows.length > frame.at + 1) {
      if (!flipped) continue
      rows.length = frame.at + 1
      row.open = false
    } else if (!frame.self) {
      rows.length = frame.at
    } else if (flipped && !capped) {
      capped = appendBelow(rows, row, whole, cap, false)
    } else {
      row.open = false
    }
  }
  return { rows, capped, matches: found }
}

/** The index of the row that holds the row at `index`, or -1 for the root. */
export function parentIndex(rows: readonly TreeRow[], index: number): number {
  const depth = rows[index]?.depth ?? 0
  for (let at = index - 1; at >= 0; at -= 1) if (rows[at].depth < depth) return at
  return -1
}

/** The rows that hold the row at `index`, nearest first, ending with the root. */
export function ancestorsOf(rows: readonly TreeRow[], index: number): TreeRow[] {
  const chain: TreeRow[] = []
  for (let at = parentIndex(rows, index); at >= 0; at = parentIndex(rows, at)) chain.push(rows[at])
  return chain
}

export function indexOfPath(rows: readonly TreeRow[], path: string): number {
  for (let at = 0; at < rows.length; at += 1) if (rows[at].path === path) return at
  return -1
}

function clip(text: string, limit: number): string {
  return text.length > limit ? `${text.slice(0, limit)}…` : text
}

/** How a row's key reads: bare when it is a plain name, quoted otherwise, `(root)` for none. */
export function keyLabel(key: string | number | null): string {
  if (key === null) return '(root)'
  if (typeof key === 'number') return String(key)
  return NAME.test(key) ? clip(key, 200) : clip(JSON.stringify(key), 200)
}

/** A plain value as JSON text, cut short when it is long. Kept numbers show their own digits. */
export function valueLabel(value: unknown, limit = 500): string {
  if (typeof value === 'string') {
    return value.length > limit
      ? `${JSON.stringify(value.slice(0, limit))}…`
      : JSON.stringify(value)
  }
  if (isRawJson(value)) return value.rawJSON
  return String(value ?? null)
}

/** `{3}` for an object and `[12]` for a list. */
export function countLabel(kind: JsonKind, count: number): string {
  return kind === 'array' ? `[${count}]` : `{${count}}`
}

function brief(value: unknown): string {
  const kind = kindOf(value)
  if (kind === 'array') return (value as unknown[]).length > 0 ? '[…]' : '[]'
  if (kind === 'object') return Object.keys(value as object).length > 0 ? '{…}' : '{}'
  return valueLabel(value, 24)
}

/** A one-line look inside a list or an object, ended once it is about `limit` long. */
export function previewLabel(value: unknown, limit = 80): string {
  const kind = kindOf(value)
  if (kind !== 'array' && kind !== 'object') return valueLabel(value, limit)
  const keys = kind === 'object' ? Object.keys(value as object) : null
  const count = keys ? keys.length : (value as unknown[]).length
  if (count === 0) return keys ? '{}' : '[]'
  const parts: string[] = []
  let length = 0
  while (parts.length < count && length < limit) {
    const key = keys ? keys[parts.length] : parts.length
    const inner = brief((value as Record<string | number, unknown>)[key])
    const part = keys ? `${keyLabel(key)}: ${inner}` : inner
    parts.push(part)
    length += part.length + 2
  }
  if (parts.length < count) parts.push('…')
  return keys ? `{ ${parts.join(', ')} }` : `[${parts.join(', ')}]`
}

/** What copying a value gives: a string's own text, a number's digits, JSON for the rest. */
export function copyText(value: unknown): string {
  if (typeof value === 'string') return value
  if (isRawJson(value)) return value.rawJSON
  if (typeof value === 'object' && value !== null) return JSON.stringify(value, null, 2)
  return String(value ?? null)
}

/** Where `query` first shows in `text`, whatever the case, as a start and an end. */
export function matchRange(text: string, query: string): [number, number] | null {
  if (!query) return null
  const lower = text.toLowerCase()
  // A few letters change length when lowered; their offsets would not line up.
  if (lower.length !== text.length) return null
  const at = lower.indexOf(query.toLowerCase())
  return at < 0 ? null : [at, at + query.length]
}
