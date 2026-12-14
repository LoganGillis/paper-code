import { javascriptLanguage, typescriptLanguage } from '@codemirror/lang-javascript'
import type { syntaxTree } from '@codemirror/language'
import type { PageType } from '@shared/api'
import {
  CSV_GLOBALS,
  DATE_GLOBALS,
  DATE_MEMBERS,
  FORMAT_GLOBALS,
  GROUPED_MEMBERS,
  JSON_GLOBALS,
  SECRET_GLOBALS,
  TABLE_MEMBERS,
  helperStatics,
  type HelperDoc,
  type HelperReturn
} from '@shared/helpers/docs'
import { NATIVE_GLOBALS, NATIVE_MEMBERS, NATIVE_STATICS, type NativeMember } from './native-docs'
import type { PageData } from './page-data'
import {
  BOOLEAN,
  DATE,
  NULL,
  NUMBER,
  STRING,
  UNDEFINED,
  UNKNOWN,
  arrayOf,
  columnOf,
  columnShape,
  columnsOf,
  merge,
  mergeColumns,
  nativeType,
  objectOf,
  tupleOf,
  uniqueColumns,
  type Column,
  type FunctionShape,
  type Shape
} from './shapes'

export type Tree = ReturnType<typeof syntaxTree>
export type Node = Tree['topNode']

export type SpecMode = 'csv' | 'json' | 'module'

export type PageRef = {
  id: string
  title: string
  type: PageType
  /** `Space` or `Space/Folder`, for display. */
  where: string
}

export type Resolution =
  | { status: 'ok'; page: PageRef; data: PageData | null }
  | { status: 'missing' | 'ambiguous'; message: string }
  /** The page list is not known yet. */
  | { status: 'unknown' }

export type PageOption = {
  /** The shortest name that reaches the page. */
  spec: string
  /** Longer names that also reach it: `Space/Title`, `Space/Folder/Title`. */
  paths: () => string[]
  page: PageRef
  /** True for a page in the script's own space. */
  near: boolean
  /** Reads the page if needed. */
  load: () => Promise<PageData | null>
}

/** Everything outside the script that inference needs. */
export type Env = {
  /** Changes whenever an answer below could. */
  version: number
  /** The page the script runs as. */
  pageId: string
  resolve: (spec: string, mode: SpecMode, fromPageId: string) => Resolution
  /** Pages a script can load in `mode`, nearest first, each with its shortest spec. */
  options: (mode: SpecMode) => PageOption[]
  /** Secret names a run would see, or null while they are not known. */
  secrets: string[] | null
}

export const EMPTY_ENV: Env = {
  version: 0,
  pageId: '',
  resolve: () => ({ status: 'unknown' }),
  options: () => [],
  secrets: null
}

export const REQUIRE_DOC: HelperDoc = {
  label: 'require',
  kind: 'function',
  detail: '(name) → module',
  info: 'Load a page by name: a CSV as a $Table, a JSON page as its value, a script as its exports.',
  snippet: 'require("${name}")',
  args: ['page']
}

const HELPER_GLOBALS = new Map<string, HelperDoc>(
  [
    ...DATE_GLOBALS,
    ...CSV_GLOBALS,
    ...JSON_GLOBALS,
    ...SECRET_GLOBALS,
    ...FORMAT_GLOBALS,
    REQUIRE_DOC
  ].map((doc) => [doc.label, doc])
)

/** The docs for a global that is not shadowed: a `$` helper, `require`, or a sandbox built-in. */
export function globalDoc(name: string): HelperDoc | NativeMember | null {
  return HELPER_GLOBALS.get(name) ?? NATIVE_GLOBALS.find((item) => item.label === name) ?? null
}

function byLabel<T extends { label: string }>(list: readonly T[]): Map<string, T> {
  return new Map(list.map((item) => [item.label, item]))
}

const TABLE_DOCS = byLabel(TABLE_MEMBERS)
const GROUPED_DOCS = byLabel(GROUPED_MEMBERS)
const DATE_DOCS = byLabel(DATE_MEMBERS)
/** The methods of a `$` helper with statics (`$csv`, `$json`, `$date`, `$fmt`, `$Table`). */
function staticDoc(owner: string, name: string): HelperDoc | null {
  return helperStatics(owner)?.find((doc) => doc.label === name) ?? null
}

/** The helper whose methods `shape` lists after a dot, if it is one. */
export function staticsOf(shape: Shape): string | null {
  if (shape.t === 'namespace') return helperStatics(shape.name) ? shape.name : null
  if (shape.t === 'function' && shape.statics) return shape.statics
  return null
}

/** Globals with static members even when the native docs have none for them. */
const NAMESPACES = new Set([
  'Math',
  'JSON',
  'Object',
  'Array',
  'Number',
  'String',
  'Boolean',
  'Date',
  'Promise',
  'console',
  'Symbol',
  'Reflect',
  '$Table',
  '$Date'
])

const NOT_EXPRESSIONS = new Set([
  'Equals',
  'Star',
  'Spread',
  'Arrow',
  'ArithOp',
  'LogicOp',
  'CompareOp',
  'BitOp',
  'UpdateOp',
  'Optional',
  'TypeAnnotation',
  'TypeArgList',
  'TypeParamList',
  'LineComment',
  'BlockComment',
  'InterpolationStart',
  'InterpolationEnd',
  '⚠'
])

const SCOPES = new Set([
  'Script',
  'FunctionDeclaration',
  'FunctionExpression',
  'ArrowFunction',
  'MethodDeclaration',
  'Property',
  'Block',
  'ForStatement',
  'CatchClause',
  'ClassBody'
])

const FUNCTIONS = new Set([
  'FunctionDeclaration',
  'FunctionExpression',
  'ArrowFunction',
  'MethodDeclaration'
])

export function isFunctionNode(node: Node): boolean {
  return FUNCTIONS.has(node.name) || (node.name === 'Property' && !!node.getChild('ParamList'))
}

export function isExpression(node: Node): boolean {
  const first = node.name.charCodeAt(0)
  if (node.name === 'null' || node.name === 'this' || node.name === 'super') return true
  return first >= 65 && first <= 90 && !NOT_EXPRESSIONS.has(node.name)
}

export function children(node: Node): Node[] {
  const out: Node[] = []
  for (let child = node.firstChild; child; child = child.nextSibling) out.push(child)
  return out
}

/** The expression children of a node, in order. */
export function expressions(node: Node): Node[] {
  return children(node).filter(isExpression)
}

function keyOf(node: Node): string {
  return `${node.from}:${node.to}:${node.type.id}`
}

type Scope = { parent: Scope | null; vars: Map<string, Node>; fn: boolean }

export type CallTarget = {
  /** The `CallExpression` or `NewExpression`. */
  node: Node
  name: string
  /** What the method is called on, or null for a plain function. */
  receiver: Shape | null
  receiverNode: Node | null
  doc: HelperDoc | null
  native: NativeMember | null
  fn: FunctionShape | null
  args: Node[]
}

export type ModuleExports = {
  /** True when the page uses `export`. */
  esm: boolean
  /** What `require` returns. */
  value: Shape
}

const moduleCache = new Map<string, { version: number; source: string; exports: ModuleExports }>()

const MAX_STEPS = 40_000
const MAX_DEPTH = 80
const MAX_MODULE_DEPTH = 3
const MAX_CALL_SITES = 4

/** Types for one version of one script. Every answer is memoised; nothing here throws. */
export class Analysis {
  private scopes = new Map<string, Scope>()
  private root: Scope = { parent: null, vars: new Map(), fn: true }
  private assignments = new Map<string, Node[]>()
  private typeDefs = new Map<string, Node>()
  /** Calls of a plain name, `total(row)`, for typing a function's parameters. */
  private calls = new Map<string, Node[]>()
  private memo = new Map<string, Shape>()
  private busy = new Set<string>()
  private steps = 0
  private depth = 0
  /** Property names the script assigns to (`row.total = …`), which may add columns. */
  readonly assignedProps = new Set<string>()
  readonly imports: Node[] = []
  /** True when a type was cut short because a page has not been read yet. */
  waiting = false

  constructor(
    readonly source: string,
    readonly tree: Tree,
    readonly env: Env,
    readonly typescript = false,
    /** The page whose code this is; differs from `env.pageId` inside an imported module. */
    readonly pageId = env.pageId,
    private moduleDepth = 0
  ) {
    try {
      this.build()
    } catch {
      // A half-built scope table only costs precision.
    }
  }

  text(node: Node): string {
    return this.source.slice(node.from, node.to)
  }

  private build(): void {
    const stack: Scope[] = []
    this.tree.iterate({
      enter: (ref) => {
        const name = ref.name
        if (SCOPES.has(name)) {
          const node = ref.node
          const scope: Scope =
            stack.length === 0
              ? this.root
              : {
                  parent: stack[stack.length - 1],
                  vars: new Map(),
                  fn: name !== 'Block' && name !== 'ForStatement' && name !== 'CatchClause'
                }
          this.scopes.set(keyOf(node), scope)
          stack.push(scope)
          return
        }
        if (name === 'VariableDefinition') {
          this.declare(ref.node, stack)
        } else if (name === 'CallExpression') {
          const callee = ref.node.firstChild
          if (callee?.name === 'VariableName') {
            const called = this.text(callee)
            const list = this.calls.get(called)
            if (list) list.push(ref.node)
            else this.calls.set(called, [ref.node])
          }
        } else if (name === 'PatternProperty') {
          const node = ref.node
          const first = node.firstChild
          if (first?.name === 'PropertyName' && !node.getChild(':')) this.declare(first, stack)
        } else if (name === 'AssignmentExpression') {
          const target = ref.node.firstChild
          if (target?.name === 'VariableName') {
            const list = this.assignments.get(this.text(target))
            if (list) list.push(ref.node)
            else this.assignments.set(this.text(target), [ref.node])
          } else if (target?.name === 'MemberExpression') {
            const prop = target.getChild('PropertyName')
            if (prop) this.assignedProps.add(this.text(prop))
            const index = target.getChild('String')
            if (index) this.assignedProps.add(stringValue(this.text(index)))
          }
        } else if (name === 'ImportDeclaration') {
          this.imports.push(ref.node)
        } else if (name === 'TypeDefinition') {
          const node = ref.node
          const parent = node.parent?.name
          if (parent === 'InterfaceDeclaration' || parent === 'TypeAliasDeclaration') {
            this.typeDefs.set(this.text(node), node)
          }
        }
      },
      leave: (ref) => {
        if (SCOPES.has(ref.name)) stack.pop()
      }
    })
  }

  private declare(node: Node, stack: Scope[]): void {
    let scope = stack[stack.length - 1] ?? this.root
    const parent = node.parent
    if (parent?.name === 'FunctionDeclaration') {
      scope = stack[stack.length - 2] ?? this.root
    } else if (parent?.name === 'VariableDeclaration' && parent.firstChild?.name === 'var') {
      while (!scope.fn && scope.parent) scope = scope.parent
    }
    const name = this.text(node)
    if (!scope.vars.has(name)) scope.vars.set(name, node)
  }

  private scopeOf(node: Node): Scope {
    for (let current: Node | null = node; current; current = current.parent) {
      if (!SCOPES.has(current.name)) continue
      const scope = this.scopes.get(keyOf(current))
      if (scope) return scope
    }
    return this.root
  }

  /** The definition a name refers to at `at`, or null for a global. */
  definition(name: string, at: Node): Node | null {
    for (let scope: Scope | null = this.scopeOf(at); scope; scope = scope.parent) {
      const found = scope.vars.get(name)
      if (found) return found
    }
    return null
  }

  /** Every name visible at `at`, innermost first. */
  visibleNames(at: Node): Map<string, Node> {
    const out = new Map<string, Node>()
    for (let scope: Scope | null = this.scopeOf(at); scope; scope = scope.parent) {
      for (const [name, node] of scope.vars) if (!out.has(name)) out.set(name, node)
    }
    return out
  }

  isDeclared(name: string): boolean {
    for (const scope of this.scopes.values()) if (scope.vars.has(name)) return true
    return false
  }

  /** The shape of an expression. */
  typeOf(node: Node | null | undefined): Shape {
    if (!node) return UNKNOWN
    const key = keyOf(node)
    const known = this.memo.get(key)
    if (known) return known
    if (this.busy.has(key) || this.depth > MAX_DEPTH || this.steps > MAX_STEPS) return UNKNOWN
    this.busy.add(key)
    this.steps += 1
    this.depth += 1
    let shape: Shape = UNKNOWN
    try {
      shape = this.compute(node)
    } catch {
      shape = UNKNOWN
    }
    this.depth -= 1
    this.busy.delete(key)
    this.memo.set(key, shape)
    return shape
  }

  private compute(node: Node): Shape {
    switch (node.name) {
      case 'String':
      case 'TemplateString':
        return STRING
      case 'Number':
        return NUMBER
      case 'BooleanLiteral':
        return BOOLEAN
      case 'null':
        return NULL
      case 'RegExp':
        return { t: 'regexp' }
      case 'VariableName': {
        const name = this.text(node)
        const def = this.definition(name, node)
        return def ? this.typeOf(def) : this.globalShape(name)
      }
      case 'VariableDefinition':
      case 'PropertyName':
        return this.definitionShape(node)
      case 'ParenthesizedExpression':
        return this.typeOf(expressions(node)[0])
      case 'MemberExpression':
        return this.memberExpression(node)
      case 'CallExpression':
        return this.callShape(node)
      case 'NewExpression':
        return this.newShape(node)
      case 'DynamicImport': {
        const spec = node.getChild('String')
        return { t: 'promise', value: spec ? this.loaded(spec, 'module', 'namespace') : UNKNOWN }
      }
      case 'ArrayExpression':
        return this.arrayShape(node)
      case 'ObjectExpression':
        return this.objectShape(node)
      case 'ArrowFunction':
      case 'FunctionExpression':
      case 'FunctionDeclaration':
      case 'MethodDeclaration':
        return this.functionShape(node)
      case 'AwaitExpression':
        return awaited(this.typeOf(expressions(node)[0]))
      case 'ConditionalExpression': {
        const [, yes, no] = expressions(node)
        return merge(this.typeOf(yes), this.typeOf(no))
      }
      case 'BinaryExpression':
        return this.binaryShape(node)
      case 'UnaryExpression': {
        const op = node.firstChild ? this.text(node.firstChild) : ''
        if (op === '!' || op === 'delete') return BOOLEAN
        if (op === 'typeof') return STRING
        if (op === 'void') return UNDEFINED
        return NUMBER
      }
      case 'PostfixExpression':
      case 'UpdateExpression': {
        const [inner] = expressions(node)
        return this.source.slice(node.from, node.to).endsWith('!') ? this.typeOf(inner) : NUMBER
      }
      case 'AssignmentExpression': {
        const list = expressions(node)
        return this.typeOf(list[list.length - 1])
      }
      case 'SequenceExpression': {
        const list = expressions(node)
        return this.typeOf(list[list.length - 1])
      }
      default:
        return UNKNOWN
    }
  }

  private globalShape(name: string): Shape {
    if (name === 'undefined') return UNDEFINED
    if (name === 'NaN' || name === 'Infinity') return NUMBER
    if (name === '$secrets') return { t: 'secrets' }
    const helper = HELPER_GLOBALS.get(name)
    if (helper) {
      const statics = helperStatics(name) ? name : undefined
      if (helper.kind === 'class') return { t: 'namespace', name }
      if (helper.kind === 'function') return { ...helperFunction(helper), statics }
      if (statics) return { t: 'namespace', name }
      return helperReturn(helper.returns)
    }
    if (NAMESPACES.has(name) || NATIVE_STATICS[name]) return { t: 'namespace', name }
    const native = NATIVE_GLOBALS.find((item) => item.label === name)
    if (native) return nativeMemberShape(native, UNKNOWN)
    return UNKNOWN
  }

  /** The shape a declared name has, from where it is declared. */
  private definitionShape(def: Node): Shape {
    const parent = def.parent
    if (!parent) return UNKNOWN
    switch (parent.name) {
      case 'VariableDeclaration':
        return this.declaredShape(def)
      case 'ImportDeclaration': {
        const spec = parent.getChild('String')
        if (!spec) return UNKNOWN
        const star = def.prevSibling?.name === 'as'
        return this.loaded(spec, 'module', star ? 'namespace' : 'default')
      }
      case 'ImportGroup': {
        const spec = parent.parent?.getChild('String')
        if (!spec) return UNKNOWN
        const aliased = def.prevSibling?.name === 'as' ? def.prevSibling.prevSibling : null
        const name = this.text(aliased ?? def)
        if (name === 'default') return this.loaded(spec, 'module', 'default')
        return this.member(this.loaded(spec, 'module', 'named'), name)
      }
      case 'ParamList':
        return this.paramShape(def)
      case 'ForOfSpec':
        return this.element(this.typeOf(afterKeyword(parent, 'of')))
      case 'ForInSpec':
        return STRING
      case 'FunctionDeclaration':
        return this.functionShape(parent)
      case 'ArrayPattern':
        return this.arrayPatternItem(parent, def)
      case 'PatternProperty':
        return this.patternPropertyShape(parent)
      default:
        return UNKNOWN
    }
  }

  private declaredShape(def: Node): Shape {
    let next = def.nextSibling
    let annotation: Node | null = null
    if (next?.name === 'TypeAnnotation') {
      annotation = next
      next = next.nextSibling
    }
    const init = next?.name === 'Equals' ? nextExpression(next) : null
    let shape = init ? this.typeOf(init) : UNKNOWN
    if (isVague(shape) && def.name === 'VariableDefinition') {
      // `let x; … x = $csv("orders")`
      for (const assignment of this.assignments.get(this.text(def)) ?? []) {
        if (this.definition(this.text(def), assignment)?.from !== def.from) continue
        const assigned = this.typeOf(assignment)
        if (!isVague(assigned)) {
          shape = assigned
          break
        }
      }
    }
    if (shape.t === 'unknown' && annotation) shape = this.annotationShape(annotation)
    return shape
  }

  /** The value a destructuring pattern takes apart. */
  patternSource(pattern: Node): Shape {
    const parent = pattern.parent
    if (!parent) return UNKNOWN
    switch (parent.name) {
      case 'VariableDeclaration':
        return this.declaredShape(pattern)
      case 'ParamList':
        return this.paramShape(pattern)
      case 'ForOfSpec':
        return this.element(this.typeOf(afterKeyword(parent, 'of')))
      case 'ArrayPattern':
        return this.arrayPatternItem(parent, pattern)
      case 'PatternProperty':
        return this.patternPropertyShape(parent)
      default:
        return UNKNOWN
    }
  }

  private arrayPatternItem(pattern: Node, item: Node): Shape {
    const source = this.patternSource(pattern)
    let index = 0
    let rest = false
    for (
      let child = pattern.firstChild;
      child && child.from < item.from;
      child = child.nextSibling
    ) {
      if (child.name === ',') index += 1
      rest = child.name === 'Spread'
    }
    if (rest) return source.t === 'array' ? arrayOf(source.item) : arrayOf(this.element(source))
    if (source.t === 'array' && source.tuple) return source.tuple[index] ?? UNDEFINED
    return this.element(source)
  }

  private patternPropertyShape(property: Node): Shape {
    const pattern = property.parent
    if (!pattern) return UNKNOWN
    const source = this.patternSource(pattern)
    if (property.getChild('Spread')) return source
    const key = property.getChild('PropertyName') ?? property.getChild('String')
    if (!key) return UNKNOWN
    const name = key.name === 'String' ? stringValue(this.text(key)) : this.text(key)
    const shape = this.member(source, name)
    if (!isVague(shape)) return shape
    // `{ qty = 1 }`
    const equals = property.getChild('Equals')
    const fallback = equals ? nextExpression(equals) : null
    return fallback ? this.typeOf(fallback) : shape
  }

  private paramShape(param: Node): Shape {
    const list = param.parent
    const fn = list?.parent
    if (!list || !fn) return UNKNOWN
    let index = 0
    for (let child = list.firstChild; child && child.from < param.from; child = child.nextSibling) {
      if (child.name === ',') index += 1
    }
    if (param.prevSibling?.name === 'Spread') return arrayOf(UNKNOWN)
    const given = this.callbackParam(fn, index)
    if (given.t !== 'unknown') return given
    let next = param.nextSibling
    if (next?.name === 'Optional') next = next.nextSibling
    let annotation: Node | null = null
    if (next?.name === 'TypeAnnotation') {
      annotation = next
      next = next.nextSibling
    }
    if (next?.name === 'Equals') {
      const fallback = this.typeOf(nextExpression(next))
      if (fallback.t !== 'unknown') return fallback
    }
    return annotation ? this.annotationShape(annotation) : this.passedShape(fn, index)
  }

  /** What the script's own calls pass to parameter `index` of a function it declares. */
  private passedShape(fn: Node, index: number): Shape {
    let named: Node | null = null
    if (fn.name === 'FunctionDeclaration') named = fn.getChild('VariableDefinition')
    else if (fn.parent?.name === 'VariableDeclaration' && fn.prevSibling?.name === 'Equals') {
      named = fn.prevSibling.prevSibling
      if (named?.name === 'TypeAnnotation') named = named.prevSibling
    }
    if (named?.name !== 'VariableDefinition') return UNKNOWN
    const name = this.text(named)
    for (const call of (this.calls.get(name) ?? []).slice(0, MAX_CALL_SITES)) {
      // A call from inside the function says nothing new, and would recurse.
      if (call.from >= fn.from && call.to <= fn.to) continue
      if (this.definition(name, call)?.from !== named.from) continue
      const arg = expressions(call.getChild('ArgList') ?? call)[index]
      if (!arg || arg.prevSibling?.name === 'Spread') continue
      const shape = this.typeOf(arg)
      if (shape.t !== 'unknown') return shape
    }
    return UNKNOWN
  }

  /** What a callback's parameter receives, from the call the callback is passed to. */
  private callbackParam(fn: Node, index: number): Shape {
    const parent = fn.parent
    if (!parent) return UNKNOWN
    if (parent.name === 'ArgList') {
      const call = parent.parent
      const target = call ? this.callTarget(call) : null
      if (!target) return UNKNOWN
      const argIndex = target.args.findIndex((arg) => arg.from === fn.from)
      return this.callbackArgument(target, argIndex, index)
    }
    // `assign({ total: (row) => … })`, `agg({ total: (rows) => … })`
    if (parent.name === 'Property' && parent.parent?.name === 'ObjectExpression') {
      const args = parent.parent.parent
      const call = args?.name === 'ArgList' ? args.parent : null
      const target = call ? this.callTarget(call) : null
      if (!target?.receiver) return UNKNOWN
      if (target.receiver.t === 'table' && target.name === 'assign') {
        return index === 0 ? rowOf(target.receiver) : index === 1 ? NUMBER : UNKNOWN
      }
      if (target.receiver.t === 'grouped' && target.name === 'agg') {
        return index === 0 ? arrayOf(rowOf(target.receiver)) : UNKNOWN
      }
    }
    return UNKNOWN
  }

  private callbackArgument(target: CallTarget, argIndex: number, index: number): Shape {
    const receiver = target.receiver
    const name = target.name
    if (!receiver) return UNKNOWN
    if (receiver.t === 'table') {
      if (name === 'reduce' && argIndex === 0) {
        if (index === 0) return target.args[1] ? this.typeOf(target.args[1]) : UNKNOWN
        return index === 1 ? rowOf(receiver) : index === 2 ? NUMBER : UNKNOWN
      }
      if (!ROW_CALLBACKS.has(name) || argIndex !== 0) return UNKNOWN
      return index === 0 ? rowOf(receiver) : index === 1 ? NUMBER : UNKNOWN
    }
    if (receiver.t === 'grouped') {
      if (!GROUP_CALLBACKS.has(name) || argIndex !== 0) return UNKNOWN
      if (index === 0) return { t: 'table', columns: receiver.columns, exact: receiver.exact }
      if (index === 1) {
        const keys = receiver.keys.map((key) =>
          plain(
            receiver.columns.find((column) => column.name === key),
            key
          )
        )
        return { t: 'row', columns: keys, exact: receiver.exact }
      }
      return index === 2 && name !== 'having' ? NUMBER : UNKNOWN
    }
    if (receiver.t === 'array') {
      const item = receiver.item
      if (name === 'sort' || name === 'toSorted') return index < 2 ? item : UNKNOWN
      if (name === 'reduce' || name === 'reduceRight') {
        if (index === 0) return target.args[1] ? this.typeOf(target.args[1]) : item
        return index === 1 ? item : index === 2 ? NUMBER : receiver
      }
      if (ITEM_CALLBACKS.has(name) && argIndex === 0) {
        return index === 0 ? item : index === 1 ? NUMBER : index === 2 ? receiver : UNKNOWN
      }
      return UNKNOWN
    }
    if (receiver.t === 'promise') {
      return name === 'then' && argIndex === 0 && index === 0 ? receiver.value : UNKNOWN
    }
    if (receiver.t === 'set') return name === 'forEach' && index === 0 ? receiver.item : UNKNOWN
    if (receiver.t === 'string') {
      return (name === 'replace' || name === 'replaceAll') && argIndex === 1 ? STRING : UNKNOWN
    }
    if (receiver.t === 'namespace' && receiver.name === 'Array' && name === 'from') {
      if (argIndex !== 1) return UNKNOWN
      return index === 0
        ? this.element(this.typeOf(target.args[0]))
        : index === 1
          ? NUMBER
          : UNKNOWN
    }
    return UNKNOWN
  }

  private annotationShape(annotation: Node, depth = 0): Shape {
    const type = annotation.name === 'TypeAnnotation' ? annotation.lastChild : annotation
    if (!type || depth > 4) return UNKNOWN
    if (type.name === 'ArrayType') {
      return arrayOf(this.annotationShape(type.firstChild ?? type, depth + 1))
    }
    if (type.name === 'ObjectType') {
      const props = new Map<string, Shape>()
      for (const prop of type.getChildren('PropertyType')) {
        const name = prop.getChild('PropertyDefinition')
        const inner = prop.getChild('TypeAnnotation')
        if (name)
          props.set(this.text(name), inner ? this.annotationShape(inner, depth + 1) : UNKNOWN)
      }
      return { t: 'object', props, more: true }
    }
    if (type.name !== 'TypeName') return UNKNOWN
    const name = this.text(type)
    if (name === 'string') return STRING
    if (name === 'number') return NUMBER
    if (name === 'boolean') return BOOLEAN
    if (name === 'Date') return { t: 'nativeDate' }
    if (name === '$Date') return DATE
    if (name === '$Table') return { t: 'table', columns: [], exact: false }
    const def = this.typeDefs.get(name)
    const body = def?.parent?.getChild('ObjectType')
    return body ? this.annotationShape(body, depth + 1) : UNKNOWN
  }

  private memberExpression(node: Node): Shape {
    const object = node.firstChild
    if (!object) return UNKNOWN
    const receiver = this.typeOf(object)
    const prop = node.getChild('PropertyName')
    if (prop) return this.member(receiver, this.text(prop))
    const index = expressions(node)[1]
    if (!index) return UNKNOWN
    if (index.name === 'String') return this.member(receiver, stringValue(this.text(index)))
    if (index.name === 'Number' && receiver.t === 'array' && receiver.tuple) {
      return receiver.tuple[Number(this.text(index))] ?? UNDEFINED
    }
    if (receiver.t === 'array' || receiver.t === 'table' || receiver.t === 'string') {
      return this.element(receiver)
    }
    if (receiver.t === 'object') {
      let all: Shape | null = null
      for (const value of receiver.props.values()) all = all ? merge(all, value) : value
      return all ?? UNKNOWN
    }
    if (receiver.t === 'secrets') return STRING
    return UNKNOWN
  }

  /** What iterating or indexing a value gives. */
  element(shape: Shape): Shape {
    if (shape.t === 'table') return rowOf(shape)
    if (shape.t === 'array') return shape.item
    if (shape.t === 'set') return shape.item
    if (shape.t === 'string') return STRING
    return UNKNOWN
  }

  /** The shape of `shape.name`. */
  member(shape: Shape, name: string): Shape {
    switch (shape.t) {
      case 'table': {
        if (name === 'rows') return arrayOf(rowOf(shape))
        if (name === 'columns') {
          return arrayOf({ t: 'string', values: shape.columns.map((column) => column.name) })
        }
        if (name === 'default') return shape
        if (/^\d+$/.test(name)) return rowOf(shape)
        const doc = TABLE_DOCS.get(name)
        if (!doc) return UNKNOWN
        return doc.kind === 'method' ? helperFunction(doc) : helperReturn(doc.returns)
      }
      case 'grouped': {
        if (name === 'groups') return arrayOf(arrayOf(rowOf(shape)))
        const doc = GROUPED_DOCS.get(name)
        if (!doc) return UNKNOWN
        return doc.kind === 'method' ? helperFunction(doc) : helperReturn(doc.returns)
      }
      case 'row': {
        const column = shape.columns.find((item) => item.name === name)
        return column ? columnShape(column) : this.nativeMember(shape, name)
      }
      case 'object':
        return shape.props.get(name) ?? this.nativeMember(shape, name)
      case 'date': {
        const doc = DATE_DOCS.get(name)
        if (!doc) return UNKNOWN
        return doc.kind === 'method' ? helperFunction(doc) : helperReturn(doc.returns)
      }
      case 'secrets':
        return STRING
      case 'function': {
        const doc = shape.statics ? staticDoc(shape.statics, name) : null
        return doc ? helperFunction(doc) : this.nativeMember(shape, name)
      }
      case 'namespace': {
        if (helperStatics(shape.name)) {
          const doc = staticDoc(shape.name, name)
          return doc ? helperFunction(doc) : UNKNOWN
        }
        const native = NATIVE_STATICS[shape.name]?.find((item) => item.label === name)
        if (native) return nativeMemberShape(native, UNKNOWN)
        if (shape.name === 'Math') return NUMBER
        return UNKNOWN
      }
      case 'array':
        if (name === 'length') return NUMBER
        return this.nativeMember(shape, name)
      case 'string':
        if (name === 'length') return NUMBER
        return this.nativeMember(shape, name)
      default:
        return this.nativeMember(shape, name)
    }
  }

  private nativeMember(shape: Shape, name: string): Shape {
    const native = NATIVE_MEMBERS[nativeType(shape)]?.find((item) => item.label === name)
    return native ? nativeMemberShape(native, shape) : UNKNOWN
  }

  /** What a call is calling: receiver, name, docs, arguments. */
  callTarget(call: Node): CallTarget | null {
    if (call.name !== 'CallExpression' && call.name !== 'NewExpression') return null
    const callee = call.name === 'NewExpression' ? call.getChild('VariableName') : call.firstChild
    const list = call.getChild('ArgList')
    if (!callee) return null
    const args = list ? expressions(list) : []
    const base = { node: call, args, doc: null, native: null, fn: null }
    if (callee.name === 'VariableName') {
      const name = this.text(callee)
      if (call.name === 'NewExpression') {
        return { ...base, name, receiver: null, receiverNode: null }
      }
      if (this.definition(name, callee)) {
        const shape = this.typeOf(callee)
        const fn = shape.t === 'function' ? shape : null
        return { ...base, name, receiver: null, receiverNode: null, fn }
      }
      const doc = HELPER_GLOBALS.get(name) ?? null
      const native = doc ? null : (NATIVE_GLOBALS.find((item) => item.label === name) ?? null)
      return { ...base, name, receiver: null, receiverNode: null, doc, native }
    }
    if (callee.name === 'MemberExpression') {
      const object = callee.firstChild
      const prop = callee.getChild('PropertyName')
      if (!object || !prop) return null
      const name = this.text(prop)
      const receiver = this.typeOf(object)
      const found = this.memberDoc(receiver, name)
      const shape = found.doc || found.native ? null : this.member(receiver, name)
      return {
        ...base,
        ...found,
        name,
        receiver,
        receiverNode: object,
        fn: shape?.t === 'function' ? shape : null
      }
    }
    const shape = this.typeOf(callee)
    return {
      ...base,
      name: '',
      receiver: null,
      receiverNode: null,
      fn: shape.t === 'function' ? shape : null
    }
  }

  /** The documentation for `receiver.name`, if it is a known member. */
  memberDoc(receiver: Shape, name: string): { doc: HelperDoc | null; native: NativeMember | null } {
    let doc: HelperDoc | null = null
    if (receiver.t === 'table') doc = TABLE_DOCS.get(name) ?? null
    else if (receiver.t === 'grouped') doc = GROUPED_DOCS.get(name) ?? null
    else if (receiver.t === 'date') doc = DATE_DOCS.get(name) ?? null
    else {
      const owner = staticsOf(receiver)
      if (owner) doc = staticDoc(owner, name)
    }
    if (doc) return { doc, native: null }
    const list =
      receiver.t === 'namespace'
        ? NATIVE_STATICS[receiver.name]
        : NATIVE_MEMBERS[nativeType(receiver)]
    // A row's own columns shadow Object.prototype docs.
    if (receiver.t === 'row' && receiver.columns.some((column) => column.name === name)) {
      return { doc: null, native: null }
    }
    if (receiver.t === 'object' && receiver.props.has(name)) return { doc: null, native: null }
    return { doc: null, native: list?.find((item) => item.label === name) ?? null }
  }

  private callShape(node: Node): Shape {
    const target = this.callTarget(node)
    if (!target) return UNKNOWN
    const { receiver, name, args } = target
    if (!receiver) {
      if (target.fn) return target.fn.returns
      if (!target.doc && !target.native) return plainCall(name)
      switch (name) {
        case '$csv':
          return this.loaded(args[0], 'csv', 'default')
        case '$json':
          return this.loaded(args[0], 'json', 'default')
        case 'require':
          return this.loaded(args[0], 'module', 'require')
      }
      if (target.doc) return helperReturn(target.doc.returns)
      const fromName = plainCall(name)
      if (fromName.t !== 'unknown') return fromName
      return target.native ? nativeReturn(target.native, UNKNOWN) : UNKNOWN
    }
    const owner = staticsOf(receiver)
    if (owner) return this.helperStatic(owner, name, args, target)
    if (receiver.t === 'table') return this.tableMethod(receiver, name, args)
    if (receiver.t === 'grouped') return this.groupedMethod(receiver, name, args)
    if (receiver.t === 'date') return helperReturn(target.doc?.returns)
    if (receiver.t === 'namespace') return this.staticCall(receiver.name, name, args, target)
    if (receiver.t === 'array') return this.arrayMethod(receiver, name, args, target)
    if (receiver.t === 'promise') {
      if (name === 'then') {
        const result = args[0] ? this.returnOf(args[0]) : receiver.value
        return { t: 'promise', value: awaited(result) }
      }
      return receiver
    }
    if (target.fn) return target.fn.returns
    if (receiver.t === 'string') {
      if (name === 'split') return arrayOf(STRING)
      if (name === 'match') return arrayOf(STRING)
      const known = STRING_RETURNS[name]
      if (known) return known
    }
    if (receiver.t === 'number' && NUMBER_TO_STRING.has(name)) return STRING
    if (receiver.t === 'nativeDate' && !target.native) {
      if (name.startsWith('get') || name === 'valueOf') return NUMBER
      if (name.startsWith('to')) return STRING
    }
    if (receiver.t === 'map' && name === 'has') return BOOLEAN
    if (receiver.t === 'set' && name === 'has') return BOOLEAN
    return target.native ? nativeReturn(target.native, receiver) : UNKNOWN
  }

  private newShape(node: Node): Shape {
    const target = this.callTarget(node)
    if (!target) return UNKNOWN
    const arg = target.args[0]
    switch (target.name) {
      case '$Table':
        return arg ? this.tableFromRows(this.typeOf(arg)) : { t: 'table', columns: [], exact: true }
      case 'Date':
        return { t: 'nativeDate' }
      case 'Map':
      case 'WeakMap':
        return { t: 'map' }
      case 'Set':
        return { t: 'set', item: arg ? this.element(this.typeOf(arg)) : UNKNOWN }
      case 'Promise':
        return { t: 'promise', value: UNKNOWN }
      case 'RegExp':
        return { t: 'regexp' }
      case 'Array':
        return arrayOf(UNKNOWN)
      case 'Error':
      case 'TypeError':
      case 'RangeError':
        return objectOf({ name: STRING, message: STRING, stack: STRING })
      default:
        return UNKNOWN
    }
  }

  private tableFromRows(rows: Shape): Shape {
    if (rows.t === 'table') return { t: 'table', columns: rows.columns, exact: rows.exact }
    const item = rows.t === 'array' ? rows.item : UNKNOWN
    const found = columnsOf(item)
    return found && item.t !== 'table'
      ? { t: 'table', columns: found.columns, exact: found.exact }
      : { t: 'table', columns: [], exact: false }
  }

  /** What a method of a `$` helper returns: `$csv.save`, `$json.get`, `$Table.from`, … */
  private helperStatic(owner: string, name: string, args: Node[], target: CallTarget): Shape {
    const arg = (index: number): Shape => (args[index] ? this.typeOf(args[index]) : UNKNOWN)
    const unknownTable: Shape = { t: 'table', columns: [], exact: false }
    switch (`${owner}.${name}`) {
      case '$Table.fromRows':
        return this.tableFromRows(arg(0))
      case '$Table.from':
      case '$Table.fromJson':
      case '$json.toTable':
        return this.tableFromData(arg(0))
      case '$csv.save':
        return this.tableFromData(arg(1))
      case '$csv.parse':
      case '$Table.fromCsv':
        return unknownTable
      case '$json.save': {
        const value = arg(1)
        return value.t === 'table' ? arrayOf(rowOf(value)) : value
      }
      case '$json.parse':
      case '$json.unflatten':
        return UNKNOWN
      case '$json.clone':
      case '$json.sortKeys':
      case '$json.set':
        return arg(0)
      case '$json.get': {
        const path = args[1]?.name === 'String' ? stringValue(this.text(args[1])) : null
        return path === null ? UNKNOWN : this.atPath(arg(0), path)
      }
      case '$json.pick':
      case '$json.omit': {
        const from = arg(0)
        const keys = this.strings(args.slice(1))
        if (from.t !== 'object' || !keys) return objectOf({})
        const props = new Map(
          [...from.props].filter(([key]) => keys.includes(key) === (name === 'pick'))
        )
        return { t: 'object', props, more: from.more }
      }
      case '$json.merge':
        return args.map((node) => this.typeOf(node)).reduce(spread, objectOf({}))
      case '$json.diff':
        return arrayOf(objectOf({ path: STRING, change: STRING, from: UNKNOWN, to: UNKNOWN }))
      case '$json.flatten':
        return { t: 'object', props: new Map(), more: true }
      default:
        return helperReturn(target.doc?.returns)
    }
  }

  /** The value at a literal `a.b[0]` path inside a known shape. */
  private atPath(shape: Shape, path: string): Shape {
    let current = shape
    for (const part of path.split(/[.[\]]+/).filter(Boolean)) {
      if (current.t === 'array') current = current.item
      else if (current.t === 'object') current = current.props.get(part) ?? UNKNOWN
      else if (current.t === 'row') current = this.member(current, part)
      else return UNKNOWN
      if (current.t === 'unknown') return UNKNOWN
    }
    return current
  }

  /** The table `$Table.from` builds from a value of this shape; nested objects make `a.b` columns. */
  private tableFromData(data: Shape): Shape {
    if (data.t === 'table') return { t: 'table', columns: data.columns, exact: data.exact }
    let rows = data
    if (data.t === 'object') {
      const lists = [...data.props.values()].filter((value) => value.t === 'array')
      if (lists.length !== 1 || data.more) return { t: 'table', columns: [], exact: false }
      rows = lists[0]
    }
    const item = rows.t === 'array' ? rows.item : UNKNOWN
    const found = item.t === 'row' || item.t === 'object' ? columnsOf(item) : null
    if (!found) return { t: 'table', columns: [], exact: false }
    const nested = found.columns.some((column) => {
      const shape = columnShape(column)
      return shape.t === 'object' || shape.t === 'unknown' || shape.t === 'row'
    })
    return { t: 'table', columns: found.columns, exact: found.exact && !nested }
  }

  private staticCall(space: string, name: string, args: Node[], target: CallTarget): Shape {
    const first = args[0] ? this.typeOf(args[0]) : UNKNOWN
    if (space === 'Object') {
      if (name === 'keys') {
        if (first.t === 'object' && !first.more) {
          return arrayOf({ t: 'string', values: [...first.props.keys()] })
        }
        const found = first.t === 'row' ? first.columns.map((column) => column.name) : null
        return arrayOf(found ? { t: 'string', values: found } : STRING)
      }
      if (name === 'values' || name === 'entries') {
        let value: Shape | null = null
        const cells =
          first.t === 'object'
            ? [...first.props.values()]
            : first.t === 'row'
              ? first.columns.map(columnShape)
              : []
        for (const cell of cells) value = value ? merge(value, cell) : cell
        return arrayOf(name === 'values' ? (value ?? UNKNOWN) : tupleOf([STRING, value ?? UNKNOWN]))
      }
      if (name === 'assign') {
        return args.map((arg) => this.typeOf(arg)).reduce(spread, objectOf({}))
      }
      if (name === 'freeze' || name === 'seal') return first
    }
    if (space === 'Array') {
      if (name === 'isArray') return BOOLEAN
      if (name === 'from') {
        return arrayOf(args[1] ? this.returnOf(args[1]) : this.element(first))
      }
      if (name === 'of') return arrayOf(first)
    }
    if (space === 'Promise') {
      if (name === 'resolve') return { t: 'promise', value: awaited(first) }
      if (name === 'all' && first.t === 'array') {
        const value = first.tuple ? tupleOf(first.tuple.map(awaited)) : arrayOf(awaited(first.item))
        return { t: 'promise', value }
      }
      return { t: 'promise', value: UNKNOWN }
    }
    if (space === 'JSON') return name === 'stringify' ? STRING : UNKNOWN
    if (space === 'Math') return NUMBER
    if (space === 'console') return UNDEFINED
    if (space === 'Date') return NUMBER
    if (space === 'String') return STRING
    if (space === 'Number') {
      return name === 'parseFloat' || name === 'parseInt' ? NUMBER : BOOLEAN
    }
    return target.native ? nativeReturn(target.native, UNKNOWN) : UNKNOWN
  }

  private arrayMethod(
    receiver: Extract<Shape, { t: 'array' }>,
    name: string,
    args: Node[],
    target: CallTarget
  ): Shape {
    const same = arrayOf(receiver.item)
    switch (name) {
      case 'map':
        return arrayOf(args[0] ? this.returnOf(args[0]) : UNKNOWN)
      case 'flatMap': {
        const result = args[0] ? this.returnOf(args[0]) : UNKNOWN
        return arrayOf(result.t === 'array' ? result.item : result)
      }
      case 'flat':
        return arrayOf(receiver.item.t === 'array' ? receiver.item.item : receiver.item)
      case 'filter':
      case 'slice':
      case 'sort':
      case 'reverse':
      case 'toSorted':
      case 'toReversed':
      case 'toSpliced':
      case 'splice':
      case 'fill':
      case 'with':
      case 'copyWithin':
        return same
      case 'concat': {
        let item = receiver.item
        for (const arg of args) {
          const other = this.typeOf(arg)
          item = merge(item, other.t === 'array' ? other.item : other)
        }
        return arrayOf(item)
      }
      case 'find':
      case 'findLast':
      case 'at':
      case 'pop':
      case 'shift':
        return receiver.item
      case 'reduce':
      case 'reduceRight': {
        const start = args[1] ? this.typeOf(args[1]) : UNKNOWN
        if (!isVague(start)) return start
        const result = args[0] ? this.returnOf(args[0]) : UNKNOWN
        return result.t === 'unknown' && !args[1] ? receiver.item : result
      }
      case 'join':
      case 'toString':
        return STRING
      case 'includes':
      case 'some':
      case 'every':
        return BOOLEAN
      case 'indexOf':
      case 'lastIndexOf':
      case 'findIndex':
      case 'findLastIndex':
      case 'push':
      case 'unshift':
        return NUMBER
      case 'forEach':
        return UNDEFINED
      default:
        return target.native ? nativeReturn(target.native, receiver) : UNKNOWN
    }
  }

  /** What calling the function written (or named) at `node` returns. */
  private returnOf(node: Node): Shape {
    const shape = this.typeOf(node)
    return shape.t === 'function' ? shape.returns : UNKNOWN
  }

  private strings(args: Node[]): string[] | null {
    const out: string[] = []
    for (const arg of args) {
      if (arg.name !== 'String') return null
      out.push(stringValue(this.text(arg)))
    }
    return out
  }

  private tableMethod(table: Extract<Shape, { t: 'table' }>, name: string, args: Node[]): Shape {
    const columns = table.columns
    const exact = table.exact
    const find = (column: string): Column =>
      plain(
        columns.find((item) => item.name === column),
        column
      )
    const out = (next: Column[], sure = exact): Shape => ({
      t: 'table',
      columns: uniqueColumns(next),
      exact: sure
    })
    switch (name) {
      case 'head':
      case 'tail':
      case 'where':
      case 'sort':
      case 'dropNull':
      case 'sample':
      case 'slice':
      case 'skip':
      case 'top':
      case 'bottom':
      case 'fillDown':
      case 'intersect':
      case 'except':
        return out(columns)
      case 'trim':
      case 'replace': {
        // The cells' text changes, so the values listed for the column no longer hold.
        const names = this.strings(name === 'replace' ? args.slice(0, 1) : args)
        if (!names) return out(columns, false)
        const all = name === 'trim' && names.length === 0
        return out(
          columns.map((column) =>
            all || names.includes(column.name)
              ? { ...column, values: undefined, more: undefined }
              : column
          )
        )
      }
      case 'first':
      case 'last':
      case 'find':
        return rowOf(table)
      case 'some':
      case 'every':
        return BOOLEAN
      case 'map':
        return arrayOf(args[0] ? this.returnOf(args[0]) : UNKNOWN)
      case 'reduce': {
        const start = args[1] ? this.typeOf(args[1]) : UNKNOWN
        return isVague(start) && args[0] ? this.returnOf(args[0]) : start
      }
      case 'partition': {
        const same = out(columns)
        return tupleOf([same, same])
      }
      case 'chunk':
        return arrayOf(out(columns))
      case 'pluck':
      case 'distinct':
      case 'mode': {
        const names = this.strings(args.slice(0, 1))
        const column = names?.[0] ? columns.find((item) => item.name === names[0]) : undefined
        const cell = column ? columnShape(column) : UNKNOWN
        return name === 'mode' ? cell : arrayOf(cell)
      }
      case 'std':
      case 'variance':
      case 'quantile':
        return NUMBER
      case 'toJson':
      case 'toMarkdown':
      case 'toTsv':
        return STRING
      case 'describe':
        return out(
          [
            { name: 'column', kind: 'string' },
            ...['count', 'mean', 'std', 'min', 'q1', 'median', 'q3', 'max'].map((stat): Column => ({
              name: stat,
              kind: 'number'
            }))
          ],
          true
        )
      case 'bins':
        return out(
          ['from', 'to', 'count'].map((stat): Column => ({ name: stat, kind: 'number' })),
          true
        )
      case 'countBy': {
        const names = this.strings(args.slice(0, 1))
        if (!names?.[0]) return out([], false)
        const count = names[0] === 'count' ? 'count_2' : 'count'
        return out([find(names[0]), { name: count, kind: 'number' }], exact)
      }
      case 'rank':
      case 'cumsum': {
        const names = this.strings(args.slice(0, 1))
        const given = name === 'rank' ? args[2] : args[1]
        const into = given
          ? this.strings([given])?.[0]
          : name === 'rank'
            ? 'rank'
            : names?.[0] && `${names[0]}_total`
        if (!into) return out(columns, false)
        const next = new Map(columns.map((column) => [column.name, column]))
        next.set(into, { name: into, kind: 'number' })
        return out([...next.values()])
      }
      case 'explode': {
        const names = this.strings(args.slice(0, 1))
        if (!names?.[0]) return out(columns, false)
        return out(
          columns.map((column) =>
            column.name === names[0] ? plain(undefined, column.name) : column
          )
        )
      }
      case 'split': {
        const into = args[2]?.name === 'ArrayExpression' ? this.strings(expressions(args[2])) : null
        if (!into) return out(columns, false)
        const next = new Map(columns.map((column) => [column.name, column]))
        for (const item of into) next.set(item, plain(undefined, item))
        return out([...next.values()])
      }
      case 'combine': {
        const into = this.strings(args.slice(1, 2))?.[0]
        if (!into) return out(columns, false)
        const next = new Map(columns.map((column) => [column.name, column]))
        next.set(into, { name: into, kind: 'string' })
        return out([...next.values()])
      }
      case 'reorder': {
        const names = this.strings(args)
        if (!names) return out(columns, false)
        return out([
          ...names.map(find),
          ...columns.filter((column) => !names.includes(column.name))
        ])
      }
      case 'cast': {
        const entries = args[0]?.name === 'ObjectExpression' ? this.literalEntries(args[0]) : null
        if (!entries) return out(columns, false)
        const next = new Map(columns.map((column) => [column.name, column]))
        for (const [key, value] of entries) {
          const type = value.name === 'String' ? stringValue(this.text(value)) : null
          const shape =
            type === null
              ? this.returnOf(value)
              : type === 'number' || type === 'integer'
                ? NUMBER
                : type === 'string'
                  ? STRING
                  : type === 'boolean'
                    ? BOOLEAN
                    : type.startsWith('date')
                      ? DATE
                      : UNKNOWN
          next.set(key, columnOf(key, shape))
        }
        return out([...next.values()])
      }
      case 'melt': {
        const keep =
          args[0]?.name === 'ArrayExpression'
            ? this.strings(expressions(args[0]))
            : this.strings(args.slice(0, 1))
        const label = args[1] ? this.strings([args[1]])?.[0] : 'column'
        const value = args[2] ? this.strings([args[2]])?.[0] : 'value'
        if (!keep || !label || !value) return out([], false)
        return out([...keep.map(find), { name: label, kind: 'string' }, plain(undefined, value)])
      }
      case 'pivot': {
        const names = this.strings(args.slice(0, 2))
        if (!names || names.length < 2) return out([], false)
        const across = columns.find((column) => column.name === names[1])
        const headers = across?.values && !across.more ? across.values.map(String) : []
        // A value filtered out upstream may still be listed, so the columns are a guess.
        return out([find(names[0]), ...headers.map((header) => plain(undefined, header))], false)
      }
      case 'transpose': {
        const header = this.strings(args.slice(0, 1))?.[0]
        const label = header ?? 'column'
        const across = header ? columns.find((column) => column.name === header) : undefined
        const headers = across?.values && !across.more ? across.values.map(String) : []
        return out(
          [{ name: label, kind: 'string' }, ...headers.map((item) => plain(undefined, item))],
          false
        )
      }
      case 'diff': {
        const key = this.strings(args.slice(1, 2))?.[0]
        if (!key) return out([], false)
        return out([
          find(key),
          {
            name: key === 'change' ? 'change_2' : 'change',
            kind: 'string',
            values: ['removed', 'changed', 'added']
          },
          { name: key === 'columns' ? 'columns_2' : 'columns', kind: 'string' }
        ])
      }
      case 'crossJoin': {
        const other = args[0] ? this.typeOf(args[0]) : UNKNOWN
        if (other.t !== 'table') return out(columns, false)
        const left = new Set(columns.map((column) => column.name))
        return out(
          [
            ...columns,
            ...other.columns.map((column) =>
              left.has(column.name) ? { ...column, name: `${column.name}_right` } : column
            )
          ],
          exact && other.exact
        )
      }
      case 'lookup': {
        const other = args[0] ? this.typeOf(args[0]) : UNKNOWN
        const on = args[1]
        let rightKey: string | null = null
        if (on?.name === 'String') rightKey = stringValue(this.text(on))
        else if (on?.name === 'ObjectExpression') {
          const right = this.literalEntries(on)?.get('right')
          if (right?.name === 'String') rightKey = stringValue(this.text(right))
        }
        const picked = this.strings(args.slice(2))
        if (other.t !== 'table' || rightKey === null || !picked) return out(columns, false)
        const left = new Set(columns.map((column) => column.name))
        const wanted =
          picked.length > 0
            ? picked.map(
                (item) =>
                  other.columns.find((column) => column.name === item) ?? plain(undefined, item)
              )
            : other.columns.filter((column) => column.name !== rightKey)
        return out(
          [
            ...columns,
            ...wanted.map((column) => ({
              ...column,
              name: left.has(column.name) ? `${column.name}_right` : column.name,
              blanks: true
            }))
          ],
          exact && (picked.length > 0 || other.exact)
        )
      }
      case 'union': {
        const other = args[0] ? this.typeOf(args[0]) : UNKNOWN
        if (other.t !== 'table') return out(columns, false)
        return out(mergeColumns(columns, other.columns), exact && other.exact)
      }
      case 'select': {
        const names = this.strings(args)
        return names ? out(names.map(find)) : out(columns, false)
      }
      case 'unique': {
        const names = this.strings(args)
        if (args.length === 0) return out(columns)
        return names ? out(names.map(find)) : out(columns, false)
      }
      case 'drop': {
        const names = this.strings(args)
        if (!names) return out(columns, false)
        return out(columns.filter((column) => !names.includes(column.name)))
      }
      case 'rename': {
        const map = args[0]?.name === 'ObjectExpression' ? this.literalEntries(args[0]) : null
        if (!map) return out(columns, false)
        const names = new Map<string, string>()
        for (const [key, value] of map) {
          if (value.name !== 'String') return out(columns, false)
          names.set(key, stringValue(this.text(value)))
        }
        // Two columns that end up with one name keep the first one's place and the last one's cells.
        const renamed = new Map<string, Column>()
        for (const column of columns) {
          const next = names.get(column.name) ?? column.name
          renamed.set(next, { ...column, name: next })
        }
        return out([...renamed.values()])
      }
      case 'assign': {
        const entries = args[0]?.name === 'ObjectExpression' ? this.literalEntries(args[0]) : null
        if (!entries) return out(columns, false)
        const next = new Map(columns.map((column) => [column.name, column]))
        for (const [key, value] of entries) {
          const shape = this.typeOf(value)
          next.set(key, columnOf(key, shape.t === 'function' ? shape.returns : shape))
        }
        return out([...next.values()])
      }
      case 'fill': {
        const first = args[0]
        let filled: Array<[string, Shape]> | null = null
        if (first?.name === 'String') {
          filled = [[stringValue(this.text(first)), args[1] ? this.typeOf(args[1]) : UNDEFINED]]
        } else if (first?.name === 'ObjectExpression') {
          const entries = this.literalEntries(first)
          filled = entries ? [...entries].map(([key, value]) => [key, this.typeOf(value)]) : null
        }
        if (!filled) return out(columns, false)
        const next = new Map(columns.map((column) => [column.name, column]))
        for (const [key, shape] of filled) {
          const before = next.get(key)
          if (!before || before.kind === 'empty') next.set(key, columnOf(key, shape))
        }
        // A new column appears only when the table has rows, which is not known here.
        return out(
          [...next.values()],
          exact && filled.every(([key]) => columns.some((c) => c.name === key))
        )
      }
      case 'groupBy': {
        const keys = this.strings(args)
        return { t: 'grouped', keys: keys ?? [], columns, exact: exact && keys !== null }
      }
      case 'sum':
      case 'mean':
      case 'median':
      case 'count':
        return NUMBER
      case 'min':
      case 'max': {
        const names = this.strings(args.slice(0, 1))
        const column = names?.[0] ? columns.find((item) => item.name === names[0]) : undefined
        return column ? columnShape({ ...column, values: undefined }) : UNKNOWN
      }
      case 'innerJoin':
      case 'leftJoin':
      case 'rightJoin':
      case 'fullJoin': {
        const other = args[0] ? this.typeOf(args[0]) : UNKNOWN
        if (other.t !== 'table') return out(columns, false)
        const on = args[1]
        let rightKey: string | null = null
        if (on?.name === 'String') rightKey = stringValue(this.text(on))
        else if (on?.name === 'ObjectExpression') {
          const right = this.literalEntries(on)?.get('right')
          if (right?.name === 'String') rightKey = stringValue(this.text(right))
        }
        if (rightKey === null) return out([...columns, ...other.columns], false)
        const left = new Set(columns.map((column) => column.name))
        const added = other.columns
          .filter((column) => column.name !== rightKey)
          .map((column) =>
            left.has(column.name) ? { ...column, name: `${column.name}_right` } : column
          )
          .map((column) => (name === 'innerJoin' ? column : { ...column, blanks: true }))
        // Rows only the other table has fill the key from its side, so its values can grow.
        const kept =
          name === 'rightJoin' || name === 'fullJoin'
            ? columns.map((column) => ({
                ...column,
                blanks: true,
                values: undefined,
                more: undefined
              }))
            : columns
        return out([...kept, ...added], exact && other.exact)
      }
      case 'concat': {
        const other = args[0] ? this.typeOf(args[0]) : UNKNOWN
        if (other.t === 'table') {
          return out(mergeColumns(columns, other.columns), exact && other.exact)
        }
        const found = other.t === 'array' ? columnsOf(other.item) : null
        if (!found) return out(columns, false)
        return out(mergeColumns(columns, found.columns), exact && found.exact)
      }
      case 'toObjects':
        return arrayOf(rowOf(table))
      case 'toCsv':
        return STRING
      default:
        return UNKNOWN
    }
  }

  private groupedMethod(
    group: Extract<Shape, { t: 'grouped' }>,
    name: string,
    args: Node[]
  ): Shape {
    const source = (column: string): Column =>
      plain(
        group.columns.find((item) => item.name === column),
        column
      )
    const keys = group.keys.map(source)
    const out = (extra: Column[], sure = group.exact): Shape => {
      // A spec column named like a key replaces the key's value.
      const replaced = new Map(extra.map((column) => [column.name, column]))
      return {
        t: 'table',
        columns: uniqueColumns([...keys.map((key) => replaced.get(key.name) ?? key), ...extra]),
        exact: sure
      }
    }
    switch (name) {
      case 'count':
        return out([{ name: 'count', kind: 'number' }])
      case 'sum':
      case 'mean': {
        const names = this.strings(args.slice(0, 1))
        return names?.[0] !== undefined ? out([{ name: names[0], kind: 'number' }]) : out([], false)
      }
      case 'min':
      case 'max':
      case 'median': {
        const names = this.strings(args.slice(0, 1))
        if (names?.[0] === undefined) return out([], false)
        return out([
          name === 'median'
            ? { name: names[0], kind: 'number' }
            : { ...source(names[0]), values: undefined, more: undefined }
        ])
      }
      case 'get':
      case 'having':
        return { t: 'table', columns: group.columns, exact: group.exact }
      case 'map':
        return arrayOf(args[0] ? this.returnOf(args[0]) : UNKNOWN)
      case 'each':
        return UNDEFINED
      case 'agg': {
        const entries = args[0]?.name === 'ObjectExpression' ? this.literalEntries(args[0]) : null
        if (!entries) return out([], false)
        const extra: Column[] = []
        for (const [key, value] of entries) {
          if (value.name === 'String') {
            const how = stringValue(this.text(value))
            extra.push(
              how === 'min' || how === 'max' || how === 'first' || how === 'last' || how === 'mode'
                ? { ...source(key), values: undefined, more: undefined }
                : how === 'list'
                  ? columnOf(key, arrayOf(columnShape({ ...source(key), values: undefined })))
                  : { name: key, kind: 'number' }
            )
          } else {
            const shape = this.typeOf(value)
            extra.push(columnOf(key, shape.t === 'function' ? shape.returns : UNKNOWN))
          }
        }
        return out(extra)
      }
      default:
        return UNKNOWN
    }
  }

  /** An object literal's entries when every key is written out; null when any is not. */
  literalEntries(object: Node): Map<string, Node> | null {
    const out = new Map<string, Node>()
    for (const child of children(object)) {
      if (child.name === 'Spread' || child.name === '⚠') return null
      if (child.name !== 'Property') continue
      const key = child.firstChild
      if (!key || child.getChild('Spread')) return null
      let name: string
      if (key.name === 'PropertyDefinition' || key.name === 'Number') name = this.text(key)
      else if (key.name === 'String') name = stringValue(this.text(key))
      else return null
      const colon = child.getChild(':')
      const value = colon ? nextExpression(colon) : child.getChild('ParamList') ? child : key
      if (!value) return null
      out.set(name, value)
    }
    return out
  }

  private arrayShape(node: Node): Shape {
    const items: Shape[] = []
    let spread = false
    let item: Shape | null = null
    for (const child of children(node)) {
      if (child.name === 'Spread') {
        spread = true
        continue
      }
      if (!isExpression(child)) continue
      const shape = this.typeOf(child)
      const next = child.prevSibling?.name === 'Spread' ? this.element(shape) : shape
      items.push(next)
      item = item ? merge(item, next) : next
    }
    if (!spread && items.length > 0 && items.length <= 8) return arrayOf(item ?? UNKNOWN, items)
    return arrayOf(item ?? UNKNOWN)
  }

  private objectShape(node: Node): Shape {
    const props = new Map<string, Shape>()
    let more = false
    for (const child of children(node)) {
      if (child.name !== 'Property') continue
      const first = child.firstChild
      if (!first) continue
      if (first.name === 'Spread') {
        const from = this.typeOf(nextExpression(first))
        const found = columnsOf(from)
        if (!found || from.t === 'table') more = true
        else {
          for (const column of found.columns) props.set(column.name, columnShape(column))
          if (!found.exact) more = true
        }
        continue
      }
      const key = child.getChild('PropertyDefinition') ?? (first.name === 'String' ? first : null)
      if (!key) {
        more = true
        continue
      }
      const name = key.name === 'String' ? stringValue(this.text(key)) : this.text(key)
      const colon = child.getChild(':')
      if (colon) props.set(name, this.typeOf(nextExpression(colon)))
      else if (child.getChild('ParamList')) props.set(name, this.functionShape(child))
      else {
        const def = this.definition(name, key)
        props.set(name, def ? this.typeOf(def) : this.globalShape(name))
      }
    }
    return more ? { t: 'object', props, more } : { t: 'object', props }
  }

  private binaryShape(node: Node): Shape {
    const [left, right] = expressions(node)
    const op = left?.nextSibling
    const sign = op ? this.text(op) : ''
    if (sign === 'as' || sign === 'satisfies') return this.typeOf(left)
    if (!left || !right) return UNKNOWN
    if (op?.name === 'CompareOp' || sign === 'in' || sign === 'instanceof') return BOOLEAN
    if (sign === '||' || sign === '??') {
      const first = this.typeOf(left)
      return isVague(first) ? this.typeOf(right) : merge(first, this.typeOf(right))
    }
    if (sign === '&&') return this.typeOf(right)
    if (sign === '+') {
      const a = this.typeOf(left)
      const b = this.typeOf(right)
      if (a.t === 'string' || b.t === 'string') return STRING
      return a.t === 'number' && b.t === 'number' ? NUMBER : UNKNOWN
    }
    return NUMBER
  }

  /** A function's parameters and what it returns. */
  functionShape(fn: Node): FunctionShape {
    const list = fn.getChild('ParamList')
    const params: string[] = []
    if (list) {
      let start = -1
      let end = -1
      for (const child of children(list)) {
        if (child.name === '(' || child.name === ')' || child.name === ',') {
          if (start >= 0) params.push(this.source.slice(start, end).replace(/\s+/g, ' '))
          start = -1
          continue
        }
        if (start < 0) start = child.from
        end = child.to
      }
      if (start >= 0) params.push(this.source.slice(start, end).replace(/\s+/g, ' '))
    }
    const body = fn.getChild('Block')
    let returns: Shape = UNKNOWN
    if (fn.getChild('Star')) returns = UNKNOWN
    else if (body) returns = this.returnsIn(body) ?? UNDEFINED
    else if (fn.name === 'ArrowFunction') {
      const arrow = fn.getChild('Arrow')
      returns = arrow ? this.typeOf(nextExpression(arrow)) : UNKNOWN
    }
    if (returns.t === 'unknown') {
      const annotation = list?.nextSibling
      if (annotation?.name === 'TypeAnnotation') returns = this.annotationShape(annotation)
    }
    if (fn.getChild('async')) returns = { t: 'promise', value: awaited(returns) }
    const name = fn.getChild('VariableDefinition') ?? fn.getChild('PropertyDefinition')
    return name && name.parent?.from === fn.from && name.parent.name === fn.name
      ? { t: 'function', params, returns, name: this.text(name) }
      : { t: 'function', params, returns }
  }

  private returnsIn(block: Node): Shape | null {
    let found: Shape | null = null
    let count = 0
    const walk = (node: Node): void => {
      for (let child = node.firstChild; child; child = child.nextSibling) {
        if (isFunctionNode(child) || child.name === 'ClassDeclaration') continue
        if (child.name === 'ReturnStatement') {
          count += 1
          if (count > 12) return
          const value = expressions(child)[0]
          const shape = value ? this.typeOf(value) : UNDEFINED
          found = found ? merge(found, shape) : shape
        } else if (child.firstChild) {
          walk(child)
        }
      }
    }
    walk(block)
    return found
  }

  /** What `$csv` / `$json` / `import` / `require` of the page a string names evaluates to. */
  loaded(
    spec: Node | undefined,
    mode: SpecMode,
    part: 'default' | 'named' | 'namespace' | 'require'
  ): Shape {
    const vague: Shape = mode === 'csv' ? { t: 'table', columns: [], exact: false } : UNKNOWN
    if (!spec || spec.name !== 'String') return vague
    const found = this.env.resolve(stringValue(this.text(spec)), mode, this.pageId)
    if (found.status !== 'ok') return vague
    if (!found.data) {
      this.waiting = true
      return found.page.type === 'csv' ? { t: 'table', columns: [], exact: false } : UNKNOWN
    }
    const data = found.data
    if (data.kind === 'csv') return { t: 'table', ...data.table, page: found.page.title }
    if (data.kind === 'json') return data.shape
    if (data.kind !== 'module') return UNKNOWN
    const exports = this.moduleExports(found.page.id, data.source, data.typescript)
    if (!exports) return UNKNOWN
    if (part === 'default' && exports.esm) return this.member(exports.value, 'default')
    return exports.value
  }

  private moduleExports(pageId: string, source: string, typescript: boolean): ModuleExports | null {
    if (this.moduleDepth >= MAX_MODULE_DEPTH || pageId === this.pageId) return null
    const cached = moduleCache.get(pageId)
    if (cached && cached.version === this.env.version && cached.source === source) {
      return cached.exports
    }
    const tree = (typescript ? typescriptLanguage : javascriptLanguage).parser.parse(source)
    const inner = new Analysis(source, tree, this.env, typescript, pageId, this.moduleDepth + 1)
    const exports = inner.exports()
    if (inner.waiting) this.waiting = true
    else moduleCache.set(pageId, { version: this.env.version, source, exports })
    return exports
  }

  /** What this script exports, the way a page importing it sees it. */
  exports(): ModuleExports {
    const props = new Map<string, Shape>()
    let esm = false
    let whole: Shape | null = null
    for (const node of children(this.tree.topNode)) {
      if (node.name === 'ExportDeclaration') {
        esm = true
        this.readExport(node, props)
        continue
      }
      if (node.name !== 'ExpressionStatement') continue
      const assignment = node.firstChild
      if (assignment?.name !== 'AssignmentExpression') continue
      const target = assignment.firstChild
      if (target?.name !== 'MemberExpression') continue
      const path = this.text(target).replace(/\s+/g, '')
      const value = nextExpression(assignment.getChild('Equals'))
      if (path === 'module.exports') whole = this.typeOf(value)
      else if (path.startsWith('module.exports.')) {
        props.set(path.slice('module.exports.'.length), this.typeOf(value))
      } else if (path.startsWith('exports.')) {
        props.set(path.slice('exports.'.length), this.typeOf(value))
      }
    }
    if (whole && !esm) {
      const value = whole.t === 'object' && props.size > 0 ? spread(whole, objectOf(props)) : whole
      return { esm, value }
    }
    return { esm, value: objectOf(props) }
  }

  private readExport(node: Node, props: Map<string, Shape>): void {
    const declared = node.getChild('default')
    if (declared) {
      const value = nextExpression(declared)
      props.set('default', this.typeOf(value))
      return
    }
    const group = node.getChild('ExportGroup')
    if (group) {
      for (const name of group.getChildren('VariableName')) {
        if (name.prevSibling?.name === 'as') continue
        const alias = name.nextSibling?.name === 'as' ? name.nextSibling.nextSibling : null
        props.set(this.text(alias ?? name), this.typeOf(name))
      }
      return
    }
    const fn = node.getChild('FunctionDeclaration') ?? node.getChild('ClassDeclaration')
    const fnName = fn?.getChild('VariableDefinition')
    if (fn && fnName) {
      props.set(
        this.text(fnName),
        fn.name === 'FunctionDeclaration' ? this.functionShape(fn) : UNKNOWN
      )
      return
    }
    const declaration = node.getChild('VariableDeclaration')
    if (!declaration) return
    const visit = (inner: Node): void => {
      for (const child of children(inner)) {
        if (child.name === 'VariableDefinition') props.set(this.text(child), this.typeOf(child))
        else if (child.name === 'PatternProperty') {
          const first = child.firstChild
          if (first?.name === 'PropertyName' && !child.getChild(':')) {
            props.set(this.text(first), this.typeOf(first))
          } else visit(child)
        } else if (child.name === 'ObjectPattern' || child.name === 'ArrayPattern') visit(child)
      }
    }
    visit(declaration)
  }
}

/** `$Table` methods whose first argument may be `(row, index) => …`. */
const ROW_CALLBACKS = new Set(['where', 'find', 'some', 'every', 'map', 'partition'])

/** `$Grouped` methods that take `(rows, key) => …`. */
const GROUP_CALLBACKS = new Set(['map', 'each', 'having'])

const ITEM_CALLBACKS = new Set([
  'map',
  'filter',
  'forEach',
  'find',
  'findIndex',
  'findLast',
  'findLastIndex',
  'some',
  'every',
  'flatMap'
])

const STRING_RETURNS: Record<string, Shape> = Object.fromEntries([
  ...[
    'trim',
    'trimStart',
    'trimEnd',
    'toLowerCase',
    'toUpperCase',
    'slice',
    'substring',
    'replace',
    'replaceAll',
    'padStart',
    'padEnd',
    'repeat',
    'concat',
    'charAt',
    'at',
    'normalize',
    'toString'
  ].map((name) => [name, STRING] as const),
  ...['startsWith', 'endsWith', 'includes'].map((name) => [name, BOOLEAN] as const),
  ...['indexOf', 'lastIndexOf', 'charCodeAt', 'localeCompare', 'search'].map(
    (name) => [name, NUMBER] as const
  )
])

function plainCall(name: string): Shape {
  switch (name) {
    case 'String':
    case 'encodeURIComponent':
    case 'decodeURIComponent':
    case 'encodeURI':
    case 'decodeURI':
      return STRING
    case 'Number':
    case 'parseInt':
    case 'parseFloat':
    case 'setTimeout':
    case 'setInterval':
      return NUMBER
    case 'Boolean':
    case 'isNaN':
    case 'isFinite':
      return BOOLEAN
    case 'Array':
      return arrayOf(UNKNOWN)
    default:
      return UNKNOWN
  }
}

const NUMBER_TO_STRING = new Set(['toFixed', 'toString', 'toPrecision', 'toLocaleString'])

function isVague(shape: Shape): boolean {
  return shape.t === 'unknown' || shape.t === 'null' || shape.t === 'undefined'
}

function plain(column: Column | undefined, name: string): Column {
  return column ?? { name, kind: 'unknown' }
}

export function rowOf(table: { columns: Column[]; exact: boolean }): Shape {
  return { t: 'row', columns: table.columns, exact: table.exact }
}

export function awaited(shape: Shape): Shape {
  return shape.t === 'promise' ? awaited(shape.value) : shape
}

/** `{ ...a, ...b }` */
function spread(a: Shape, b: Shape): Shape {
  if (a.t !== 'object') return b.t === 'object' ? b : UNKNOWN
  const found = columnsOf(b)
  if (!found || b.t === 'table') return { t: 'object', props: a.props, more: true }
  const props = new Map(a.props)
  for (const column of found.columns) props.set(column.name, columnShape(column))
  return a.more || !found.exact ? { t: 'object', props, more: true } : { t: 'object', props }
}

function afterKeyword(node: Node, keyword: string): Node | null {
  const word = node.getChild(keyword)
  return word ? nextExpression(word) : null
}

export function nextExpression(node: Node | null | undefined): Node | null {
  for (let next = node?.nextSibling; next; next = next.nextSibling) {
    if (isExpression(next)) return next
  }
  return null
}

/** The text a string literal holds. Works on a literal that is still being typed. */
export function stringValue(literal: string): string {
  const quote = literal[0]
  if (quote !== '"' && quote !== "'" && quote !== '`') return literal
  const closed = literal.length > 1 && literal.endsWith(quote) && !literal.endsWith(`\\${quote}`)
  const body = literal.slice(1, closed ? -1 : undefined)
  if (!body.includes('\\')) return body
  return body.replace(
    /\\(u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|[\s\S])/g,
    (_, code: string) => {
      if (code === 'n') return '\n'
      if (code === 't') return '\t'
      if (code === 'r') return '\r'
      if (code === '0') return '\0'
      if (code.length > 1) {
        const point = Number.parseInt(code.replace(/^[ux]\{?|\}$/g, ''), 16)
        return Number.isFinite(point) ? String.fromCodePoint(point) : ''
      }
      return code
    }
  )
}

export function helperReturn(returns: HelperReturn | undefined): Shape {
  switch (returns) {
    case 'date':
      return DATE
    case 'nativeDate':
      return { t: 'nativeDate' }
    case 'table':
      return { t: 'table', columns: [], exact: false }
    case 'grouped':
      return { t: 'grouped', keys: [], columns: [], exact: false }
    case 'rows':
      return arrayOf({ t: 'row', columns: [], exact: false })
    case 'row':
      return { t: 'row', columns: [], exact: false }
    case 'list':
      return arrayOf(UNKNOWN)
    case 'tables':
      return arrayOf({ t: 'table', columns: [], exact: false })
    case 'object':
      return { t: 'object', props: new Map(), more: true }
    case 'dates':
      return arrayOf(DATE)
    case 'strings':
      return arrayOf(STRING)
    case 'shape':
      return tupleOf([NUMBER, NUMBER])
    case 'secrets':
      return { t: 'secrets' }
    case 'number':
      return NUMBER
    case 'string':
      return STRING
    case 'boolean':
      return BOOLEAN
    default:
      return UNKNOWN
  }
}

/** Parameter names from a signature like `(a, b?) → x` or `(a: T, ...rest: U[]): V`. */
export function signatureParams(detail: string): string[] | null {
  if (!detail.startsWith('(')) return null
  let depth = 0
  let end = -1
  for (let index = 0; index < detail.length; index += 1) {
    const char = detail[index]
    if (char === '(' || char === '[' || char === '{' || char === '<') depth += 1
    else if (
      char === ')' ||
      char === ']' ||
      char === '}' ||
      (char === '>' && detail[index - 1] !== '=')
    ) {
      depth -= 1
      if (depth === 0) {
        end = index
        break
      }
    }
  }
  if (end < 0) return null
  const inner = detail.slice(1, end)
  const out: string[] = []
  let start = 0
  depth = 0
  for (let index = 0; index <= inner.length; index += 1) {
    const char = inner[index]
    if (char === '(' || char === '[' || char === '{' || char === '<') depth += 1
    else if (
      char === ')' ||
      char === ']' ||
      char === '}' ||
      (char === '>' && inner[index - 1] !== '=')
    ) {
      depth -= 1
    } else if ((char === ',' && depth === 0) || index === inner.length) {
      const part = inner.slice(start, index).trim()
      if (part) out.push(part)
      start = index + 1
    }
  }
  return out
}

function helperFunction(doc: HelperDoc): FunctionShape {
  return {
    t: 'function',
    params: signatureParams(doc.detail) ?? [],
    returns: helperReturn(doc.returns),
    name: doc.label,
    info: doc.info
  }
}

function nativeReturn(member: NativeMember, receiver: Shape): Shape {
  switch (member.returns) {
    case 'string':
      return STRING
    case 'number':
      return NUMBER
    case 'boolean':
      return BOOLEAN
    case 'array':
      return arrayOf(UNKNOWN)
    case 'object':
      return { t: 'object', props: new Map(), more: true }
    case 'date':
      return { t: 'nativeDate' }
    case 'promise':
      return { t: 'promise', value: UNKNOWN }
    case 'map':
      return { t: 'map' }
    case 'set':
      return { t: 'set', item: UNKNOWN }
    case 'regexp':
      return { t: 'regexp' }
    case 'element':
      return receiver.t === 'array' || receiver.t === 'set' ? receiver.item : UNKNOWN
    case 'self':
      return receiver.t === 'array' ? arrayOf(receiver.item) : receiver
    default:
      return UNKNOWN
  }
}

function nativeMemberShape(member: NativeMember, receiver: Shape): Shape {
  if (member.kind === 'property') return nativeReturn(member, receiver)
  return {
    t: 'function',
    params: signatureParams(member.detail) ?? [],
    returns: nativeReturn(member, receiver),
    name: member.label,
    info: member.info
  }
}

/** Parses and analyses a script. For tests and for pages that are not open in an editor. */
export function analyze(source: string, env: Env = EMPTY_ENV, typescript = false): Analysis {
  const tree = (typescript ? typescriptLanguage : javascriptLanguage).parser.parse(source)
  return new Analysis(source, tree, env, typescript)
}
