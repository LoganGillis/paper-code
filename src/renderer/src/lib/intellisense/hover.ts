import {
  AGG_NAMES,
  DATE_UNITS,
  SORT_DIRECTIONS,
  WEEKDAY_NAMES,
  type ArgRole,
  type WordDoc
} from '@shared/helpers/docs'
import { PAGE_TYPES } from '@shared/page-types'
import { argumentSite, columnInfo, pageInfo, shapeInfo, type Info } from './complete'
import { globalDoc, stringValue, type Analysis, type Node, type SpecMode } from './infer'

const WORDS: Partial<Record<ArgRole, WordDoc[]>> = {
  unit: DATE_UNITS,
  direction: SORT_DIRECTIONS,
  weekday: WEEKDAY_NAMES,
  agg: AGG_NAMES
}

export type Hover = { from: number; to: number; info: Info }

/** How a string names a page, if it does: `$csv("…")`, `import … from "…"`, `require("…")`. */
export function specMode(analysis: Analysis, node: Node): SpecMode | null {
  if (node.name !== 'String') return null
  const parent = node.parent
  if (parent?.name === 'ImportDeclaration' || parent?.name === 'DynamicImport') return 'module'
  const site = argumentSite(analysis, node)
  if (site?.role === 'csv' || site?.role === 'json') return site.role
  return site?.role === 'page' ? 'module' : null
}

function stringHover(analysis: Analysis, node: Node): Info | null {
  const mode = specMode(analysis, node)
  if (mode) {
    const found = analysis.env.resolve(stringValue(analysis.text(node)), mode, analysis.pageId)
    if (found.status === 'unknown') return null
    if (found.status !== 'ok') return { text: found.message }
    const data = found.data
    if (data?.kind === 'module') {
      const title = `${found.page.title} · ${PAGE_TYPES[found.page.type].label} in ${found.page.where}`
      const shape = analysis.loaded(node, 'module', 'named')
      const inner = shapeInfo('exports', shape)
      return shape.t === 'object' && shape.props.size > 0
        ? { ...inner, code: title }
        : { code: title }
    }
    return pageInfo(found, data)
  }
  const site = argumentSite(analysis, node)
  if (site && (site.role === 'column' || site.role === 'columns' || site.role === 'on')) {
    const receiver = site.target.receiver
    const columns = receiver?.t === 'table' || receiver?.t === 'grouped' ? receiver.columns : []
    const column = columns.find((item) => item.name === stringValue(analysis.text(node)))
    return column ? columnInfo(column) : null
  }
  const literal = node.parent?.name === 'Property' ? node.parent.parent : null
  const inAgg = literal?.name === 'ObjectExpression' && node.parent?.firstChild?.from !== node.from
  const role = inAgg && literal ? argumentSite(analysis, literal)?.role : site?.role
  const words = role && (!inAgg || role === 'agg') ? WORDS[role] : undefined
  if (words) {
    const text = stringValue(analysis.text(node))
    const word = words.find((item) => item.label === text)
    return word ? { code: `"${word.label}"`, text: word.info } : null
  }
  // row["Order Date"]
  const parent = node.parent
  if (
    parent?.name === 'MemberExpression' &&
    parent.firstChild &&
    parent.firstChild.from !== node.from
  ) {
    const name = stringValue(analysis.text(node))
    const receiver = analysis.typeOf(parent.firstChild)
    if (receiver.t === 'row') {
      const column = receiver.columns.find((item) => item.name === name)
      return column ? columnInfo(column) : null
    }
    const shape = analysis.member(receiver, name)
    return shape.t === 'unknown' ? null : shapeInfo(name, shape)
  }
  return null
}

function memberHover(analysis: Analysis, node: Node): Info | null {
  const object = node.parent?.firstChild
  if (!object) return null
  const receiver = analysis.typeOf(object)
  const name = analysis.text(node)
  const { doc, native } = analysis.memberDoc(receiver, name)
  const known = doc ?? native
  if (known) {
    return {
      code: `${known.label}${known.detail.startsWith('(') ? '' : ': '}${known.detail}`,
      text: known.info
    }
  }
  if (receiver.t === 'row') {
    const column = receiver.columns.find((item) => item.name === name)
    if (column) return columnInfo(column)
  }
  const shape = analysis.member(receiver, name)
  return shape.t === 'unknown' ? null : shapeInfo(name, shape)
}

const HOVERABLE = new Set(['String', 'PropertyName', 'VariableName', 'VariableDefinition'])

/** What to show when the pointer rests on `pos`. */
export function hoverAt(analysis: Analysis, pos: number): Hover | null {
  const node = [1, -1]
    .map((side) => {
      const inner = analysis.tree.resolveInner(pos, side as 1 | -1)
      return inner.parent?.name === 'String' ? inner.parent : inner
    })
    .find((inner) => HOVERABLE.has(inner.name))
  if (!node) return null
  const at = { from: node.from, to: node.to }
  let info: Info | null = null
  switch (node.name) {
    case 'String':
      info = stringHover(analysis, node)
      break
    case 'PropertyName':
      if (node.parent?.name === 'MemberExpression') info = memberHover(analysis, node)
      else {
        const shape = analysis.typeOf(node)
        info = shape.t === 'unknown' ? null : shapeInfo(analysis.text(node), shape)
      }
      break
    case 'VariableName':
    case 'VariableDefinition': {
      const name = analysis.text(node)
      const known = analysis.definition(name, node) ? null : globalDoc(name)
      if (known) {
        info = {
          code: `${known.label}${known.detail.startsWith('(') ? '' : ': '}${known.detail}`,
          text: known.info
        }
        break
      }
      const shape = analysis.typeOf(node)
      if (shape.t !== 'unknown') info = shapeInfo(name, shape)
      break
    }
  }
  return info ? { ...at, info } : null
}
