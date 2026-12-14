import { DATE_UNITS, type ArgRole } from '@shared/helpers/docs'
import { argumentSite } from './complete'
import { specMode } from './hover'
import { nextExpression, stringValue, type Analysis, type CallTarget, type Node } from './infer'
import { closest, type Column } from './shapes'

export type Problem = { from: number; to: number; message: string }

const MAX_PROBLEMS = 50

/** Names every object has; reading one off a row is not a missing column. */
const OBJECT_NAMES = new Set(Object.getOwnPropertyNames(Object.prototype))

/** Names `$secrets` answers without a secret behind them. */
const SECRET_PROBES = new Set([
  'then',
  'catch',
  'finally',
  'valueOf',
  'constructor',
  '__proto__',
  'toString',
  'toJSON'
])

const UNITS = new Set([
  ...DATE_UNITS.flatMap((unit) => [unit.label, `${unit.label}s`]),
  'isoweek',
  'isoweeks'
])

function hint(name: string, candidates: string[]): string {
  const near = closest(name, candidates)
  return near && near !== name ? ` Did you mean "${near}"?` : ''
}

/** The columns a call's receiver certainly has, or null when that is not certain. */
function certainColumns(target: CallTarget): { columns: Column[]; label: string } | null {
  const receiver = target.receiver
  if (receiver?.t !== 'table' && receiver?.t !== 'grouped') return null
  if (!receiver.exact || receiver.columns.length === 0) return null
  const label = receiver.t === 'table' && receiver.page ? ` in ${receiver.page}` : ''
  return { columns: receiver.columns, label }
}

function missingColumn(
  name: string,
  from: number,
  to: number,
  found: { columns: Column[]; label: string }
): Problem | null {
  const names = found.columns.map((column) => column.name)
  if (names.includes(name)) return null
  return { from, to, message: `No column "${name}"${found.label}.${hint(name, names)}` }
}

/** Methods where naming a column that does not exist is how you create it. */
const CREATES = new Set(['fill', 'assign'])

/**
 * Mistakes the engine is sure of: a page that does not resolve, a column a table does not have,
 * an unknown secret or date unit. Anything uncertain, or still loading, is left alone.
 */
export function problemsIn(analysis: Analysis): Problem[] {
  const problems: Problem[] = []
  const add = (problem: Problem | null): void => {
    if (problem && problems.length < MAX_PROBLEMS) problems.push(problem)
  }

  const checkColumn = (node: Node, target: CallTarget, role: ArgRole | null): void => {
    if (role !== 'column' && role !== 'columns' && role !== 'on') return
    if (CREATES.has(target.name)) return
    const found = certainColumns(target)
    if (!found) return
    add(missingColumn(stringValue(analysis.text(node)), node.from, node.to, found))
    if (role !== 'on') return
    const other = target.args[0] ? analysis.typeOf(target.args[0]) : null
    if (other?.t !== 'table' || !other.exact || other.columns.length === 0) return
    const label = other.page ? ` in ${other.page}` : ' in the other table'
    add(
      missingColumn(stringValue(analysis.text(node)), node.from, node.to, {
        columns: other.columns,
        label
      })
    )
  }

  const checkString = (node: Node): void => {
    const text = analysis.text(node)
    if (text.length < 2 || !text.endsWith(text[0])) return
    const value = stringValue(text)
    // An empty string is one that is about to be filled in.
    if (!value) return
    const mode = specMode(analysis, node)
    if (mode) {
      const found = analysis.env.resolve(value, mode, analysis.pageId)
      if (found.status === 'missing' || found.status === 'ambiguous') {
        add({ from: node.from, to: node.to, message: found.message })
      }
      return
    }
    const parent = node.parent
    if (!parent) return
    if (parent.name === 'ArgList') {
      const site = argumentSite(analysis, node)
      if (!site) return
      if (site.role === 'secret') {
        const names = analysis.env.secrets
        if (names && value && !names.includes(value)) {
          add({
            from: node.from,
            to: node.to,
            message: `No secret named "${value}" in this space.${hint(value, names)}`
          })
        }
        return
      }
      if (site.role === 'unit') {
        if (site.target.receiver?.t !== 'date') return
        if (!UNITS.has(value.trim().toLowerCase())) {
          const units = DATE_UNITS.map((unit) => unit.label)
          add({
            from: node.from,
            to: node.to,
            message: `Unknown unit: ${value}.${hint(value, units)}`
          })
        }
        return
      }
      checkColumn(node, site.target, site.role)
      return
    }
    if (parent.name === 'ArrayExpression') {
      const site = argumentSite(analysis, parent)
      if (site?.role === 'column') checkColumn(node, site.target, site.role)
      return
    }
    if (parent.name === 'Property' && parent.parent?.name === 'ObjectExpression') {
      const site = argumentSite(analysis, parent.parent)
      if (!site) return
      const isKey = parent.firstChild?.from === node.from
      if (isKey) checkKey(node, value, parent, site.target, site.role)
      else if (site.role === 'on') {
        const key = parent.firstChild ? analysis.text(parent.firstChild) : ''
        if (key === 'left') {
          const found = certainColumns(site.target)
          if (found) add(missingColumn(value, node.from, node.to, found))
        } else if (key === 'right') {
          const other = site.target.args[0] ? analysis.typeOf(site.target.args[0]) : null
          if (other?.t === 'table' && other.exact && other.columns.length > 0) {
            const label = other.page ? ` in ${other.page}` : ' in the other table'
            add(missingColumn(value, node.from, node.to, { columns: other.columns, label }))
          }
        }
      }
      return
    }
    if (parent.name === 'MemberExpression' && parent.firstChild?.from !== node.from) {
      checkMember(parent, value, node)
    }
  }

  /** A key of `rename({…})`, `where({…})`, or `agg({…})`, which names an existing column. */
  const checkKey = (
    node: Node,
    name: string,
    property: Node,
    target: CallTarget,
    role: ArgRole | null
  ): void => {
    if (CREATES.has(target.name)) return
    if (role !== 'column' && role !== 'agg') return
    if (role === 'agg') {
      // `{ n: "count" }` and `{ total: (rows) => … }` name a new column.
      const value = nextExpression(property.getChild(':'))
      const how = value?.name === 'String' ? stringValue(analysis.text(value)) : null
      if (how === null || how === 'count') return
    }
    const found = certainColumns(target)
    if (found) add(missingColumn(name, node.from, node.to, found))
  }

  /** `row.typo`, `row["typo"]`, `$secrets.TYPO` */
  const checkMember = (member: Node, name: string, at: Node): void => {
    const object = member.firstChild
    if (!object) return
    const up = member.parent
    // Assigning creates the property; calling it is a method, not a column.
    if (up?.name === 'AssignmentExpression' && up.firstChild?.from === member.from) return
    if (up?.name === 'CallExpression' && up.firstChild?.from === member.from) return
    if (up?.name === 'UpdateExpression' || up?.name === 'PostfixExpression') return
    const receiver = analysis.typeOf(object)
    if (receiver.t === 'secrets') {
      const names = analysis.env.secrets
      if (!names || names.includes(name) || SECRET_PROBES.has(name)) return
      add({
        from: at.from,
        to: at.to,
        message: `No secret named "${name}" in this space.${hint(name, names)}`
      })
      return
    }
    if (receiver.t !== 'row' || !receiver.exact || receiver.columns.length === 0) return
    if (OBJECT_NAMES.has(name) || analysis.assignedProps.has(name)) return
    add(missingColumn(name, at.from, at.to, { columns: receiver.columns, label: '' }))
  }

  analysis.tree.iterate({
    enter: (ref) => {
      if (problems.length >= MAX_PROBLEMS) return false
      if (ref.name === 'String') {
        checkString(ref.node)
        return false
      }
      if (ref.name === 'PropertyName') {
        const node = ref.node
        if (node.parent?.name === 'MemberExpression')
          checkMember(node.parent, analysis.text(node), node)
        return false
      }
      if (ref.name === 'PropertyDefinition') {
        const node = ref.node
        const property = node.parent
        const object = property?.name === 'Property' ? property.parent : null
        if (property && object?.name === 'ObjectExpression' && object.parent?.name === 'ArgList') {
          const site = argumentSite(analysis, object)
          // A shorthand `{ status }` or a method is not a column key being written out.
          if (site && property.getChild(':')) {
            checkKey(node, analysis.text(node), property, site.target, site.role)
          }
        }
        return false
      }
      return undefined
    }
  })
  return problems
}
