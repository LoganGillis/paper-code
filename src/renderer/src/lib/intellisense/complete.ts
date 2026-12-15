import {
  AGG_NAMES,
  CSV_GLOBALS,
  DATE_GLOBALS,
  DATE_MEMBERS,
  DATE_UNITS,
  FORMAT_GLOBALS,
  FORMAT_PATTERNS,
  FORMAT_TOKENS,
  GROUPED_MEMBERS,
  JSON_GLOBALS,
  SECRET_GLOBALS,
  SORT_DIRECTIONS,
  TABLE_MEMBERS,
  WEEKDAY_NAMES,
  helperStatics,
  type ArgRole,
  type HelperDoc,
  type WordDoc
} from '@shared/helpers/docs'
import { PAGE_TYPES } from '@shared/page-types'
import {
  REQUIRE_DOC,
  children,
  expressions,
  isFunctionNode,
  staticsOf,
  stringValue,
  type Analysis,
  type CallTarget,
  type Node,
  type PageOption,
  type SpecMode
} from './infer'
import { NATIVE_GLOBALS, NATIVE_MEMBERS, NATIVE_STATICS, type NativeMember } from './native-docs'
import type { PageData } from './page-data'
import {
  columnShape,
  columnsOf,
  describe,
  isIdent,
  kindWord,
  literalText,
  nativeType,
  rowsText,
  type Column,
  type Shape
} from './shapes'

export type ItemKind =
  | 'column'
  | 'value'
  | 'page'
  | 'folder'
  | 'secret'
  | 'method'
  | 'property'
  | 'function'
  | 'constant'
  | 'class'
  | 'variable'
  | 'keyword'
  | 'import'

/** What a tooltip shows: a line of code, a sentence or two, and a small grid. */
export type Info = { code?: string; text?: string; grid?: string[][] }

export type Item = {
  label: string
  kind: ItemKind
  detail?: string
  info?: Info | (() => Info | Promise<Info>)
  /** Text to insert when it is not the label. */
  insert?: string
  /** A snippet template (`${name}` fields) to insert instead. */
  snippet?: string
  /** Replace from here rather than from the list's start (`.name` → `["name"]`). */
  replaceFrom?: number
  /** Adds `import name from "spec"` after the script's imports. */
  addImport?: { name: string; spec: string }
  /** In a string: leave the caret inside instead of stepping past the closing quote. */
  stay?: boolean
  /** Open the list again once inserted. */
  again?: boolean
  boost?: number
}

export type Completions = {
  from: number
  /** Where the replaced text ends, when it runs past the caret. */
  to?: number
  items: Item[]
  /** While what is typed still matches this, the list is filtered rather than rebuilt. */
  filter: RegExp
  /** Set inside a string literal: the quote and whether it is already closed. */
  string?: { quote: string; closed: boolean }
  /** Nothing else belongs in the list: no keywords, no local names. */
  only?: boolean
}

const WORD = /^[\w$]*$/

const DATA_BOOST = 90
const MEMBER_BOOST = 20

/** The role an argument plays, from the documented roles of a helper. */
export function roleAt(args: ArgRole[] | undefined, index: number): ArgRole | null {
  if (!args || index < 0) return null
  if (index < args.length) return args[index]
  return args[args.length - 1] === 'columns' ? 'columns' : null
}

const COMPLETES_IN_STRING = new Set<ArgRole>([
  'column',
  'columns',
  'direction',
  'on',
  'unit',
  'format',
  'weekday',
  'csv',
  'json',
  'secret',
  'page'
])

/** A doc snippet, with its first quoted field emptied when a list can fill it in. */
function helperSnippet(doc: HelperDoc): { snippet?: string; again?: boolean } {
  if (!doc.snippet) return {}
  const first = doc.args?.[0]
  if (first && COMPLETES_IN_STRING.has(first) && /\("\$\{\w+\}"/.test(doc.snippet)) {
    let snippet = doc.snippet.replace(/\("\$\{\w+\}"/, '("${}"')
    // An empty field, so the column's values can be offered once the caret gets there.
    if (doc.args?.includes('value')) snippet = snippet.replace('${value}', '${}')
    return { snippet, again: true }
  }
  return { snippet: doc.snippet }
}

function helperItem(doc: HelperDoc, boost: number): Item {
  return {
    label: doc.label,
    kind: doc.kind,
    detail: doc.detail,
    info: {
      code: `${doc.label}${doc.detail.startsWith('(') ? '' : ': '}${doc.detail}`,
      text: doc.info
    },
    boost,
    ...helperSnippet(doc)
  }
}

function nativeItem(member: NativeMember, boost: number, kind?: ItemKind): Item {
  return {
    label: member.label,
    kind: kind ?? member.kind,
    detail: member.detail,
    info: {
      code: `${member.label}${member.detail.startsWith('(') ? '' : ': '}${member.detail}`,
      text: member.info
    },
    boost,
    ...(member.snippet ? { snippet: member.snippet } : {})
  }
}

function valuesText(column: Column, max = 6): string {
  const values = column.values ?? []
  if (values.length === 0) return ''
  const shown = values.slice(0, max).map(literalText)
  return `${shown.join(', ')}${values.length > max || column.more ? ', …' : ''}`
}

export function columnInfo(column: Column): Info {
  const values = valuesText(column)
  return {
    code: `${isIdent(column.name) ? column.name : JSON.stringify(column.name)}: ${kindWord(column)}`,
    ...(values ? { text: `${column.blanks ? 'Some cells are empty. ' : ''}Values: ${values}` } : {})
  }
}

/** A table at a glance: its size, then one line per column. */
export function tableInfo(
  table: { columns: Column[]; exact: boolean; rows?: number; rowsMore?: boolean },
  title = '$Table'
): Info {
  const rows = rowsText(table)
  const count = `${table.columns.length}${table.exact ? '' : '+'} ${table.columns.length === 1 ? 'column' : 'columns'}`
  const shown = table.columns.slice(0, 12)
  const grid = shown.map((column) => [column.name, kindWord(column), valuesText(column, 3)])
  if (table.columns.length > shown.length) {
    grid.push([`… ${table.columns.length - shown.length} more`, '', ''])
  }
  return { code: `${title} · ${rows ? `${rows} × ` : ''}${count}`, grid }
}

export function shapeInfo(name: string, shape: Shape): Info {
  if (shape.t === 'table') return tableInfo(shape, `${name}: $Table`)
  if (shape.t === 'row') {
    return {
      code: `${name}: row`,
      grid: shape.columns
        .slice(0, 12)
        .map((column) => [column.name, kindWord(column), valuesText(column, 3)])
    }
  }
  if (shape.t === 'grouped') {
    return { code: `${name}: $Grouped`, text: `Grouped by ${shape.keys.join(', ') || 'columns'}.` }
  }
  if (shape.t === 'object' && shape.props.size > 0) {
    const keys = [...shape.props].slice(0, 12)
    const grid = keys.map(([key, value]) => [key, describe(value, 1), ''])
    if (shape.props.size > keys.length || shape.more) grid.push(['…', '', ''])
    return { code: `${name}: object`, grid }
  }
  if (shape.t === 'array' && (shape.item.t === 'object' || shape.item.t === 'row')) {
    const inner = shapeInfo(name, shape.item)
    const length = shape.length === undefined ? '' : ` · ${shape.length} items`
    return { ...inner, code: `${name}: ${shape.item.t === 'row' ? 'row' : 'object'}[]${length}` }
  }
  if (shape.t === 'function') {
    const title = `${name}(${shape.params.join(', ')}) → ${describe(shape.returns, 1)}`
    return shape.info ? { code: title, text: shape.info } : { code: title }
  }
  if ((shape.t === 'string' || shape.t === 'number') && shape.values?.length) {
    const values = shape.values.slice(0, 6).map(literalText).join(', ')
    return {
      code: `${name}: ${shape.t}`,
      text: `Values: ${values}${shape.values.length > 6 ? ', …' : ''}`
    }
  }
  return { code: `${name}: ${describe(shape)}` }
}

export function pageInfo(option: Pick<PageOption, 'page'>, data: PageData | null): Info {
  const { page } = option
  const title = `${page.title} · ${PAGE_TYPES[page.type].label} in ${page.where}`
  if (!data) return { code: title, text: 'Reading the page…' }
  if (data.kind === 'csv') return { ...tableInfo(data.table), code: `${title} · ${sizeText(data)}` }
  if (data.kind === 'json') {
    if (data.error) return { code: title, text: `${data.error}.` }
    const inner = shapeInfo(page.title, data.shape)
    return { ...inner, code: `${title} · ${describe(data.shape, 0)}` }
  }
  return { code: title }
}

function sizeText(data: Extract<PageData, { kind: 'csv' }>): string {
  const count = data.table.columns.length
  return `${rowsText(data.table)} × ${count} ${count === 1 ? 'column' : 'columns'}`
}

function identFor(title: string): string {
  const words = title
    .replace(/\.(csv|json|js|ts)$/i, '')
    .split(/[^A-Za-z0-9_$]+/)
    .filter(Boolean)
  if (words.length === 0) return 'page'
  const name = words
    .map(
      (word, index) => (index === 0 ? word[0].toLowerCase() : word[0].toUpperCase()) + word.slice(1)
    )
    .join('')
  return /^\d/.test(name) ? `_${name}` : name
}

/** Where and what to insert so the script imports `spec` as `name`: after the last import. */
export function importEdit(
  analysis: Analysis,
  name: string,
  spec: string
): { from: number; insert: string } {
  const last = analysis.imports.filter((node) => node.parent?.name === 'Script').pop()
  const sample = last?.getChild('String')
  const quote = sample ? analysis.text(sample)[0] : "'"
  const text = spec.replace(/\\/g, '\\\\').split(quote).join(`\\${quote}`)
  const line = `import ${name} from ${quote}${text}${quote}`
  if (!last) return { from: 0, insert: `${line}\n` }
  const semicolon = analysis.text(last).trimEnd().endsWith(';') ? ';' : ''
  // An unfinished import can swallow what follows; stay on its first line.
  const end = analysis.source.indexOf('\n', last.from)
  const from = end < 0 ? analysis.source.length : Math.min(end, last.to)
  return { from, insert: `\n${line}${semicolon}` }
}

/** A name for `title` that is a valid identifier and not taken in the script. */
export function importName(title: string, taken: (name: string) => boolean): string {
  const base = isIdent(title) && !RESERVED.has(title) ? title : identFor(title)
  const safe = RESERVED.has(base) ? `${base}Page` : base
  let name = safe
  for (let suffix = 2; taken(name); suffix += 1) name = `${safe}${suffix}`
  return name
}

const RESERVED = new Set(
  (
    'await break case catch class const continue debugger default delete do else enum export ' +
    'extends false finally for function if import in instanceof let new null return static super ' +
    'switch this throw true try typeof var void while with yield'
  ).split(' ')
)

/** Sandbox globals offered when the native docs list none. */
const FALLBACK_GLOBALS = [
  'console',
  'Math',
  'JSON',
  'Object',
  'Array',
  'String',
  'Number',
  'Boolean',
  'Date',
  'Promise',
  'Map',
  'Set',
  'RegExp',
  'Error',
  'parseInt',
  'parseFloat',
  'isNaN',
  'isFinite',
  'setTimeout',
  'clearTimeout',
  'setInterval',
  'clearInterval',
  'undefined',
  'NaN',
  'Infinity'
]

function columnItems(columns: Column[], used: Set<string> = new Set()): Item[] {
  return columns
    .filter((column) => !used.has(column.name))
    .map((column, index) => ({
      label: column.name,
      kind: 'column' as const,
      detail: kindWord(column),
      info: columnInfo(column),
      // Header order, not alphabetical.
      boost: DATA_BOOST - Math.min(index, 40) * 0.5
    }))
}

function wordItems(words: WordDoc[], kind: ItemKind = 'keyword', stay = false, after = 0): Item[] {
  return words.map((word, index) => ({
    label: word.label,
    kind,
    info: { text: word.info },
    boost: DATA_BOOST - (after + index) * 0.5,
    ...(stay ? { stay } : {})
  }))
}

function valueItems(shape: Shape): Item[] {
  if (shape.t !== 'string' || !shape.values) return []
  return shape.values.map((value, index) => ({
    label: value,
    kind: 'value' as const,
    detail: 'value',
    boost: DATA_BOOST - Math.min(index, 40) * 0.5
  }))
}

/** The page lists a string in `mode` position offers, with `Space/Folder/` steps. */
function pageItems(analysis: Analysis, mode: SpecMode, typed: string): Item[] {
  const options = analysis.env.options(mode)
  const items: Item[] = []
  const slash = typed.lastIndexOf('/')
  const describeOption = (option: PageOption): Pick<Item, 'detail' | 'info'> => ({
    detail: `${PAGE_TYPES[option.page.type].label} · ${option.page.where}`,
    info: async () => pageInfo(option, await option.load())
  })
  if (slash < 0) {
    options.forEach((option, index) => {
      items.push({
        label: option.spec,
        kind: 'page',
        ...describeOption(option),
        boost: (option.near ? DATA_BOOST : 40) - Math.min(index, 60) * 0.5
      })
    })
    const spaces = new Set<string>()
    for (const option of options) {
      const space = option.page.where.split('/')[0]
      if (!option.near && space) spaces.add(space)
    }
    for (const space of spaces) {
      items.push({
        label: `${space}/`,
        kind: 'folder',
        detail: 'space',
        boost: 10,
        stay: true,
        again: true
      })
    }
    return items
  }
  const prefix = typed.slice(0, slash + 1).toLowerCase()
  const seen = new Set<string>()
  const folders = new Set<string>()
  options.forEach((option, index) => {
    for (const path of [option.spec, ...option.paths()]) {
      if (!path.toLowerCase().startsWith(prefix) || seen.has(path)) continue
      seen.add(path)
      items.push({
        label: path,
        kind: 'page',
        ...describeOption(option),
        boost: DATA_BOOST - Math.min(index, 60) * 0.5
      })
    }
    const where = `${option.page.where}/`
    if (where.toLowerCase().startsWith(prefix) && where.length > prefix.length) folders.add(where)
  })
  for (const folder of folders) {
    items.push({
      label: folder,
      kind: 'folder',
      detail: 'folder',
      boost: 10,
      stay: true,
      again: true
    })
  }
  return items
}

function secretItems(analysis: Analysis): Item[] {
  return (analysis.env.secrets ?? []).map((name) => ({
    label: name,
    kind: 'secret' as const,
    detail: 'secret',
    boost: DATA_BOOST
  }))
}

function receiverColumns(target: CallTarget): Column[] | null {
  const receiver = target.receiver
  if (receiver?.t === 'table' || receiver?.t === 'grouped') return receiver.columns
  return null
}

function literal(analysis: Analysis, node: Node | undefined): string | null {
  return node?.name === 'String' ? stringValue(analysis.text(node)) : null
}

function usedStrings(analysis: Analysis, nodes: Node[], except: Node): Set<string> {
  const used = new Set<string>()
  for (const node of nodes) {
    if (node.from === except.from) continue
    const text = literal(analysis, node)
    if (text !== null) used.add(text)
  }
  return used
}

/** The call an argument belongs to and its place in it; object and array literals count as one. */
export function argumentSite(
  analysis: Analysis,
  node: Node
): { target: CallTarget; index: number; role: ArgRole | null; arg: Node } | null {
  const list = node.parent
  if (list?.name !== 'ArgList' || !list.parent) return null
  const target = analysis.callTarget(list.parent)
  if (!target) return null
  const index = target.args.findIndex((arg) => arg.from === node.from)
  if (index < 0) return null
  return { target, index, role: roleAt(target.doc?.args, index), arg: node }
}

/** The format token being typed at the end of `typed`: a run of one repeated letter. */
function tokenStart(typed: string): number {
  let start = typed.length
  while (
    start > 0 &&
    /[A-Za-z]/.test(typed[start - 1]) &&
    typed[start - 1] === typed[typed.length - 1]
  ) {
    start -= 1
  }
  return start
}

type StringResult = { items: Item[]; offset?: number; filter?: RegExp }

function roleItems(
  analysis: Analysis,
  target: CallTarget,
  index: number,
  role: ArgRole | null,
  node: Node,
  typed: string
): StringResult | null {
  switch (role) {
    case 'csv':
    case 'json':
      return { items: pageItems(analysis, role, typed) }
    case 'page':
      return { items: pageItems(analysis, 'module', typed) }
    case 'secret':
      return { items: secretItems(analysis) }
    case 'column':
    case 'columns': {
      const columns = receiverColumns(target)
      if (!columns) return null
      const used = role === 'columns' ? usedStrings(analysis, target.args, node) : new Set<string>()
      if (!NUMERIC_METHODS.has(target.name)) return { items: columnItems(columns, used) }
      const numbers = columns.filter((column) => column.kind === 'number')
      const rest = columns.filter((column) => column.kind !== 'number')
      return { items: columnItems([...numbers, ...rest], used) }
    }
    case 'value': {
      const columns = receiverColumns(target)
      const name = literal(analysis, target.args[index - 1])
      const column = columns?.find((item) => item.name === name)
      return column ? { items: valueItems(columnShape(column)) } : null
    }
    case 'on': {
      const columns = receiverColumns(target)
      if (!columns) return null
      const other = target.args[0] ? analysis.typeOf(target.args[0]) : null
      if (other?.t !== 'table' || other.columns.length === 0) return { items: columnItems(columns) }
      const names = new Set(other.columns.map((column) => column.name))
      return { items: columnItems(columns.filter((column) => names.has(column.name))) }
    }
    case 'direction':
      return { items: wordItems(SORT_DIRECTIONS) }
    case 'how':
      return { items: wordItems(AGG_NAMES) }
    case 'unit': {
      const receiver = target.receiver
      const dates = receiver?.t === 'date' || (receiver && staticsOf(receiver) === '$date')
      return dates ? { items: wordItems(DATE_UNITS) } : null
    }
    case 'weekday':
      return { items: wordItems(WEEKDAY_NAMES) }
    case 'format': {
      if (typed === '') {
        return {
          items: [
            ...wordItems(FORMAT_PATTERNS, 'value'),
            ...wordItems(FORMAT_TOKENS, 'keyword', true, FORMAT_PATTERNS.length)
          ]
        }
      }
      return {
        items: wordItems(FORMAT_TOKENS, 'keyword', true),
        offset: tokenStart(typed),
        filter: /^[A-Za-z]*$/
      }
    }
    default:
      return null
  }
}

/** What the other side of a comparison can be: the known values of a column or JSON field. */
function comparedValues(analysis: Analysis, node: Node): Item[] {
  const parent = node.parent
  if (!parent) return []
  if (parent.name === 'BinaryExpression') {
    const [left, right] = expressions(parent)
    const op = left?.nextSibling
    if (op?.name !== 'CompareOp' || !right) return []
    const other = left.from === node.from ? right : left
    return valueItems(analysis.typeOf(other))
  }
  if (parent.name === 'CaseLabel') {
    const subject = parent.parent?.parent?.getChild('ParenthesizedExpression')
    return subject ? valueItems(analysis.typeOf(subject)) : []
  }
  return []
}

function stringSite(analysis: Analysis, node: Node, typed: string): StringResult | null {
  const parent = node.parent
  if (!parent) return null
  if (parent.name === 'ImportDeclaration' || parent.name === 'DynamicImport') {
    return { items: pageItems(analysis, 'module', typed) }
  }
  if (parent.name === 'ArgList') {
    const site = argumentSite(analysis, node)
    if (!site) return null
    const found = roleItems(analysis, site.target, site.index, site.role, node, typed)
    if (found) return found
    // `statuses.includes("…")`, `row.status.startsWith("…")`
    const receiver = site.target.receiver
    if (
      receiver?.t === 'array' &&
      (site.target.name === 'includes' || site.target.name === 'indexOf')
    ) {
      return { items: valueItems(receiver.item) }
    }
    if (receiver?.t === 'string' && site.index === 0) return { items: valueItems(receiver) }
    return null
  }
  if (parent.name === 'ArrayExpression') {
    const site = argumentSite(analysis, parent)
    if (site && (site.role === 'column' || site.role === 'columns')) {
      const columns = receiverColumns(site.target)
      return columns
        ? { items: columnItems(columns, usedStrings(analysis, expressions(parent), node)) }
        : null
    }
    // `["paid", "…"].includes(row.status)`
    const member = parent.parent
    const call = member?.name === 'MemberExpression' ? member.parent : null
    const target = call ? analysis.callTarget(call) : null
    if (target?.name === 'includes' && target.args[0]) {
      const used = usedStrings(analysis, expressions(parent), node)
      return {
        items: valueItems(analysis.typeOf(target.args[0])).filter((item) => !used.has(item.label))
      }
    }
    return null
  }
  if (parent.name === 'Property' && parent.parent?.name === 'ObjectExpression') {
    const site = argumentSite(analysis, parent.parent)
    if (!site) return null
    const columns = receiverColumns(site.target)
    const isKey = parent.firstChild?.from === node.from
    if (isKey) {
      if (!columns || !site.role || !KEYED_BY_COLUMN.has(site.role)) return null
      const entries = analysis.literalEntries(parent.parent)
      const used = new Set(entries ? [...entries.keys()] : [])
      used.delete(typed)
      return { items: columnItems(columns, used) }
    }
    const key = parent.firstChild
    const name = key
      ? key.name === 'String'
        ? stringValue(analysis.text(key))
        : analysis.text(key)
      : ''
    if (site.role === 'agg') return { items: wordItems(AGG_NAMES) }
    if (site.role === 'column' && site.target.name === 'where') {
      const column = columns?.find((item) => item.name === name)
      return column ? { items: valueItems(columnShape(column)) } : null
    }
    if (site.role === 'on' && columns) {
      if (name === 'left') return { items: columnItems(columns) }
      const other = site.target.args[0] ? analysis.typeOf(site.target.args[0]) : null
      return other?.t === 'table' ? { items: columnItems(other.columns) } : null
    }
    return null
  }
  if (
    parent.name === 'MemberExpression' &&
    parent.firstChild &&
    parent.firstChild.from !== node.from
  ) {
    const receiver = analysis.typeOf(parent.firstChild)
    if (receiver.t === 'secrets') return { items: secretItems(analysis) }
    if (receiver.t === 'table') return null
    const found = columnsOf(receiver)
    return found ? { items: columnItems(found.columns) } : null
  }
  const values = comparedValues(analysis, node)
  return values.length > 0 ? { items: values } : null
}

/** Methods that add up a column: its number columns are the likely answer. */
const NUMERIC_METHODS = new Set([
  'sum',
  'mean',
  'avg',
  'median',
  'min',
  'max',
  'std',
  'variance',
  'quantile',
  'cumsum',
  'bins',
  'top',
  'bottom',
  'rank'
])

const KEYED_BY_COLUMN = new Set<ArgRole>(['column', 'agg', 'assign'])

function inString(analysis: Analysis, node: Node, pos: number): Completions | null {
  const text = analysis.text(node)
  const quote = text[0]
  if (pos <= node.from) return null
  const closed = text.length > 1 && text.endsWith(quote) && !text.endsWith(`\\${quote}`)
  const end = closed ? node.to - 1 : node.to
  if (pos > end) return null
  const typed = stringValue(`${quote}${analysis.source.slice(node.from + 1, pos)}`)
  const found = stringSite(analysis, node, typed)
  if (!found || found.items.length === 0) return null
  const offset = found.offset ?? 0
  // An escape before the caret would throw the offsets off; such strings are rare.
  if (typed.length !== pos - node.from - 1) return null
  return {
    from: node.from + 1 + offset,
    to: found.offset === undefined ? end : pos,
    items: found.items,
    // A slash changes what is listed, so it ends the filter.
    filter: found.filter ?? /^[^'"`\n/]*$/,
    string: { quote, closed }
  }
}

function memberItems(analysis: Analysis, shape: Shape, dot: Node | null): Item[] | null {
  const bracket = (name: string): Pick<Item, 'insert' | 'replaceFrom'> => {
    if (isIdent(name) || !dot) return {}
    const optional = analysis.text(dot) === '?.'
    return { insert: `${optional ? '?.' : ''}[${JSON.stringify(name)}]`, replaceFrom: dot.from }
  }
  const natives = (boost: number): Item[] =>
    (NATIVE_MEMBERS[nativeType(shape)] ?? []).map((member) => nativeItem(member, boost))
  switch (shape.t) {
    case 'table':
      return TABLE_MEMBERS.map((doc) => helperItem(doc, MEMBER_BOOST))
    case 'grouped':
      return GROUPED_MEMBERS.map((doc) => helperItem(doc, MEMBER_BOOST))
    case 'date':
      return DATE_MEMBERS.map((doc) => helperItem(doc, MEMBER_BOOST))
    case 'row': {
      const names = new Set(shape.columns.map((column) => column.name))
      return [
        ...columnItems(shape.columns).map((item) => ({ ...item, ...bracket(item.label) })),
        ...natives(-40).filter((item) => !names.has(item.label))
      ]
    }
    case 'object': {
      const keys: Item[] = [...shape.props].map(([name, value], index) => ({
        label: name,
        kind: value.t === 'function' ? ('method' as const) : ('property' as const),
        detail: describe(value, 1),
        info: shapeInfo(name, value),
        boost: DATA_BOOST - Math.min(index, 40) * 0.5,
        ...bracket(name)
      }))
      return [...keys, ...natives(-40).filter((item) => !shape.props.has(item.label))]
    }
    case 'secrets':
      return secretItems(analysis).map((item) => ({ ...item, ...bracket(item.label) }))
    case 'function': {
      const statics = shape.statics ? helperStatics(shape.statics) : null
      if (statics) return statics.map((doc) => helperItem(doc, MEMBER_BOOST))
      const list = natives(MEMBER_BOOST)
      return list.length > 0 ? list : null
    }
    case 'namespace': {
      const helpers = helperStatics(shape.name)
      if (helpers) return helpers.map((doc) => helperItem(doc, MEMBER_BOOST))
      const statics = NATIVE_STATICS[shape.name]
      return statics ? statics.map((member) => nativeItem(member, MEMBER_BOOST)) : null
    }
    case 'unknown':
    case 'null':
    case 'undefined':
      return null
    default: {
      const list = natives(MEMBER_BOOST)
      return list.length > 0 ? list : null
    }
  }
}

/** Names offered for a key inside `{ … }` passed to a table method. */
function objectKeyItems(analysis: Analysis, object: Node, typing: string): Item[] | null {
  const site = argumentSite(analysis, object)
  if (!site?.role) return null
  const columns = receiverColumns(site.target)
  const entries = analysis.literalEntries(object)
  const used = new Set(entries ? [...entries.keys()] : [])
  used.delete(typing)
  const keyText = (name: string): string => (isIdent(name) ? name : JSON.stringify(name))
  if (site.role === 'on') {
    return ['left', 'right']
      .filter((name) => !used.has(name))
      .map((name) => ({
        label: name,
        kind: 'property' as const,
        detail: name === 'left' ? 'column of this table' : 'column of the other table',
        snippet: `${name}: "\${}"`,
        again: true,
        boost: DATA_BOOST
      }))
  }
  if (!columns || !KEYED_BY_COLUMN.has(site.role)) return null
  return columnItems(columns, used).map((item) => {
    const key = keyText(item.label)
    if (site.role === 'agg') return { ...item, snippet: `${key}: "\${}"`, again: true }
    if (site.role === 'assign') return { ...item, insert: `${key}: `, boost: 10 }
    return { ...item, insert: `${key}: ` }
  })
}

function patternKeyItems(analysis: Analysis, pattern: Node, typing: string): Item[] | null {
  const found = columnsOf(analysis.patternSource(pattern))
  if (!found) return null
  const used = new Set<string>()
  for (const property of pattern.getChildren('PatternProperty')) {
    const key = property.getChild('PropertyName')
    if (key) used.add(analysis.text(key))
  }
  used.delete(typing)
  return columnItems(found.columns, used).map((item) =>
    isIdent(item.label)
      ? item
      : { ...item, insert: `${JSON.stringify(item.label)}: ${importName(item.label, () => false)}` }
  )
}

function importGroupItems(analysis: Analysis, group: Node, typing: string): Item[] | null {
  const spec = group.parent?.getChild('String')
  if (!spec) return null
  const shape = analysis.loaded(spec, 'module', 'named')
  const used = new Set<string>()
  for (const child of children(group)) {
    if (child.name === 'VariableDefinition' || child.name === 'VariableName')
      used.add(analysis.text(child))
  }
  used.delete(typing)
  if (shape.t === 'table') {
    return TABLE_MEMBERS.filter((doc) => doc.kind === 'property' && !used.has(doc.label)).map(
      (doc) => helperItem(doc, DATA_BOOST)
    )
  }
  if (shape.t !== 'object') return null
  return [...shape.props]
    .filter(([name]) => name !== 'default' && isIdent(name) && !used.has(name))
    .map(([name, value]) => ({
      label: name,
      kind: value.t === 'function' ? ('function' as const) : ('variable' as const),
      detail: describe(value, 1),
      info: shapeInfo(name, value),
      boost: DATA_BOOST
    }))
}

const DOLLAR_DOCS = [
  ...DATE_GLOBALS,
  ...CSV_GLOBALS,
  ...JSON_GLOBALS,
  ...SECRET_GLOBALS,
  ...FORMAT_GLOBALS
]

/** Pages already loaded by an `import`, by page id. */
function importedPages(analysis: Analysis): Set<string> {
  const ids = new Set<string>()
  for (const declaration of analysis.imports) {
    const spec = declaration.getChild('String')
    if (!spec) continue
    const found = analysis.env.resolve(stringValue(analysis.text(spec)), 'module', analysis.pageId)
    if (found.status === 'ok') ids.add(found.page.id)
  }
  return ids
}

function globalItems(analysis: Analysis, at: Node, typed: string): Item[] {
  const visible = analysis.visibleNames(at)
  const items: Item[] = []
  for (const doc of DOLLAR_DOCS) {
    const item = helperItem(doc, typed.startsWith('$') ? 30 : 1)
    items.push(doc.args ? { ...item, again: true, snippet: `${doc.label}("\${}")` } : item)
  }
  items.push({ ...helperItem(REQUIRE_DOC, 0), again: true, snippet: 'require("${}")' })
  if (NATIVE_GLOBALS.length > 0) {
    for (const member of NATIVE_GLOBALS) {
      if (visible.has(member.label) || member.label.startsWith('$')) continue
      const kind: ItemKind = /^[A-Z]/.test(member.label)
        ? 'class'
        : member.kind === 'method'
          ? 'function'
          : 'constant'
      items.push(nativeItem(member, -1, kind))
    }
  } else {
    for (const name of FALLBACK_GLOBALS) {
      if (visible.has(name)) continue
      items.push({ label: name, kind: /^[A-Z]/.test(name) ? 'class' : 'constant', boost: -1 })
    }
  }
  if (typed.length === 0) return items
  // Auto-import: a page's name typed as a variable.
  const imported = importedPages(analysis)
  const taken = new Set(items.map((item) => item.label))
  for (const option of analysis.env.options('module').slice(0, 300)) {
    if (imported.has(option.page.id)) continue
    const name = importName(option.page.title, () => false)
    if (taken.has(name) || analysis.isDeclared(name)) continue
    taken.add(name)
    items.push({
      label: name,
      kind: 'import',
      detail: `import from "${option.spec}"`,
      info: async () => {
        const info = pageInfo(option, await option.load())
        return { ...info, text: info.text ?? `Adds import ${name} from "${option.spec}".` }
      },
      addImport: { name, spec: option.spec },
      boost: option.near ? 5 : -5
    })
  }
  return items
}

/** An empty `value` argument, as in `where("status", ¦)`: the column's values, quoted. */
export function valueSite(analysis: Analysis, pos: number): Completions | null {
  const node = analysis.tree.resolveInner(pos, -1)
  const list = node.name === 'ArgList' ? node : node.parent?.name === 'ArgList' ? node.parent : null
  if (!list?.parent || (node.name !== 'ArgList' && node.name !== ',' && node.name !== '('))
    return null
  if (!/^\s*[,)]/.test(analysis.source.slice(pos, pos + 20))) return null
  const target = analysis.callTarget(list.parent)
  if (!target) return null
  let index = 0
  for (const child of children(list)) if (child.name === ',' && child.to <= pos) index += 1
  if (roleAt(target.doc?.args, index) !== 'value') return null
  const name = literal(analysis, target.args[index - 1])
  const column = receiverColumns(target)?.find((item) => item.name === name)
  if (!column?.values?.length) return null
  return {
    from: pos,
    items: column.values.map((value, order) => ({
      label: literalText(value),
      kind: 'value' as const,
      detail: 'value',
      boost: DATA_BOOST - Math.min(order, 40) * 0.5
    })),
    filter: /^["'\w.-]*$/,
    only: true
  }
}

function insideFunctionParams(node: Node): boolean {
  for (let current: Node | null = node; current; current = current.parent) {
    if (current.name === 'ParamList') return true
    if (isFunctionNode(current) || current.name === 'Block') return false
  }
  return false
}

/** Everything the editor should offer at `pos`, or null to offer nothing from here. */
export function completionsAt(
  analysis: Analysis,
  pos: number,
  explicit = false
): Completions | null {
  const node = analysis.tree.resolveInner(pos, -1)
  const parent = node.parent
  switch (node.name) {
    case 'LineComment':
    case 'BlockComment':
    case 'RegExp':
    case 'Number':
    case 'TemplateString':
    case 'VariableDefinition':
      if (node.name === 'VariableDefinition' && parent?.name === 'ImportGroup') break
      return null
    case 'String':
      return inString(analysis, node, pos)
  }
  if (parent?.name === 'String') return inString(analysis, parent, pos)

  // `value.` and `value.na`
  if (
    parent?.name === 'MemberExpression' &&
    (node.name === 'PropertyName' || node.name === '.' || node.name === '?.')
  ) {
    const object = parent.firstChild
    if (!object || object.name === 'Number') return null
    const dot = node.name === 'PropertyName' ? node.prevSibling : node
    const items = memberItems(analysis, analysis.typeOf(object), dot)
    if (!items) return null
    return { from: node.name === 'PropertyName' ? node.from : pos, items, filter: WORD }
  }

  // `import { a, | } from "utils"`
  const group = node.name === 'ImportGroup' ? node : parent?.name === 'ImportGroup' ? parent : null
  if (group) {
    const typing =
      node === group || node.name === '{' || node.name === ',' ? '' : analysis.text(node)
    const items = importGroupItems(analysis, group, typing)
    return items ? { from: pos - typing.length, items, filter: WORD, only: true } : null
  }

  // `const { | } = row`
  const pattern =
    node.name === 'ObjectPattern'
      ? node
      : parent?.name === 'ObjectPattern'
        ? parent
        : node.name === 'PropertyName' && parent?.name === 'PatternProperty'
          ? parent.parent
          : null
  if (pattern?.name === 'ObjectPattern') {
    if (node.name === '}' || node.name === ':') return null
    const typing = node.name === 'PropertyName' ? analysis.text(node) : ''
    const items = patternKeyItems(analysis, pattern, typing)
    return items ? { from: pos - typing.length, items, filter: WORD, only: true } : null
  }

  // `orders.rename({ | })`
  const object =
    node.name === 'ObjectExpression'
      ? node
      : parent?.name === 'ObjectExpression'
        ? parent
        : node.name === 'PropertyDefinition' && parent?.name === 'Property'
          ? parent.parent
          : null
  if (object?.name === 'ObjectExpression' && node.name !== '}' && node.name !== ':') {
    const typing = node.name === 'PropertyDefinition' ? analysis.text(node) : ''
    const items = objectKeyItems(analysis, object, typing)
    if (items) return { from: pos - typing.length, items, filter: WORD, only: true }
    if (node.name === 'PropertyDefinition') return null
  }
  if (node.name === 'PropertyDefinition' || node.name === 'PropertyName') return null
  if (node.name === 'Label' || node.name === 'TypeName' || node.name === 'TypeDefinition')
    return null

  const typed = node.name === 'VariableName' ? analysis.text(node) : ''
  if (node.name !== 'VariableName' && !explicit) return null
  if (node.name !== 'VariableName') {
    const values = valueSite(analysis, pos)
    if (values) return values
  }
  if (node.name !== 'VariableName' && insideFunctionParams(node)) return null
  return {
    from: pos - typed.length,
    items: globalItems(analysis, node, typed),
    filter: /^[\w$]*$/
  }
}
