export type Span = { from: number; to: number }

type Tok = { t: 'id' | 'str' | 'tpl' | 'lit' | 'punct'; from: number; to: number; value: string }

/** A reference whose text is also a property or module name, so a rename must keep that name. */
type Shorthand = 'prop' | 'import' | 'export'
type Ref = Span & { shorthand?: Shorthand }
type Binding = { name: string; refs: Ref[]; fixed?: boolean }
type Scope = { parent: Scope | null; fn: boolean; names: Map<string, Binding> }

const ID_START = /[\p{ID_Start}$_]/u
const ID_PART = /[\p{ID_Continue}$\u200c\u200d]/u
const PUNCT_RUNS = ['...', '=>', '?.', '++', '--']

const RESERVED = new Set(
  (
    'await break case catch class const continue debugger default delete do else enum export ' +
    'extends false finally for function if implements import in instanceof interface let new ' +
    'null package private protected public return static super switch this throw true try ' +
    'typeof var void while with yield'
  ).split(' ')
)
const REGEX_AFTER = new Set(
  'return typeof instanceof in of new delete void throw case do else yield await'.split(' ')
)
const EXPR_WORDS = new Set(
  'return typeof instanceof in of new delete void throw case yield await extends as satisfies'.split(
    ' '
  )
)
const BLOCK_AFTER = new Set(['else', 'try', 'finally', 'do'])
const OPEN_ENDED = new Set('= + - * / % & | ^ ! ~ ? : < > , . ?. ( [ { ${ ... => @'.split(' '))
const LEADING = new Set('. ?. , = + - * / % & | ^ ? : < > ( [ ) ] } }$ =>'.split(' '))
const JOINING_WORDS = new Set(
  'in of instanceof as satisfies extends implements keyof typeof new void delete await yield'.split(
    ' '
  )
)
const TYPE_JOINERS = new Set(['|', '&', '=>', ':', '<', ',', '?'])
const MEMBER_MODIFIERS = new Set(
  'static get set async public private protected readonly override declare abstract accessor'.split(
    ' '
  )
)
const OBJECT_MODIFIERS = new Set(['get', 'set', 'async'])
const PARAM_MODIFIERS = new Set(['public', 'private', 'protected', 'readonly', 'override'])

function lex(source: string): Tok[] {
  const out: Tok[] = []
  const braces: boolean[] = []
  let lastSig: Tok | undefined
  let i = 0
  const push = (t: Tok['t'], from: number, to: number, value = source.slice(from, to)): void => {
    const tok = { t, from, to, value }
    out.push(tok)
    if (value !== '\n' || t !== 'punct') lastSig = tok
  }
  const regexAllowed = (): boolean => {
    if (!lastSig) return true
    if (lastSig.t === 'id') return REGEX_AFTER.has(lastSig.value)
    if (lastSig.t === 'punct') return ![')', ']', '}', '}$', '++', '--'].includes(lastSig.value)
    return false
  }
  const template = (start: number, whole: boolean): void => {
    while (i < source.length) {
      const c = source[i]
      if (c === '\\') {
        i += 2
        continue
      }
      if (c === '`') {
        i += 1
        push(whole ? 'str' : 'tpl', start, i, source.slice(start + 1, i - 1))
        return
      }
      if (c === '$' && source[i + 1] === '{') {
        push('tpl', start, i)
        push('punct', i, i + 2, '${')
        i += 2
        braces.push(true)
        return
      }
      i += 1
    }
    i = source.length
    push(whole ? 'str' : 'tpl', start, i, source.slice(start + 1))
  }

  while (i < source.length) {
    const c = source[i]
    if (c === '\n') {
      push('punct', i, i + 1, '\n')
      i += 1
      continue
    }
    if (/\s/.test(c)) {
      i += 1
      continue
    }
    if (c === '/' && source[i + 1] === '/') {
      while (i < source.length && source[i] !== '\n') i += 1
      continue
    }
    if (c === '/' && source[i + 1] === '*') {
      const end = source.indexOf('*/', i + 2)
      i = end < 0 ? source.length : end + 2
      continue
    }
    if (c === '"' || c === "'") {
      const start = i
      i += 1
      while (i < source.length && source[i] !== c && source[i] !== '\n') {
        i += source[i] === '\\' ? 2 : 1
      }
      i = Math.min(i, source.length)
      const closed = source[i] === c
      if (closed) i += 1
      push('str', start, i, source.slice(start + 1, closed ? i - 1 : i))
      continue
    }
    if (c === '`') {
      const start = i
      i += 1
      template(start, true)
      continue
    }
    if (c === '{') {
      braces.push(false)
      push('punct', i, i + 1)
      i += 1
      continue
    }
    if (c === '}') {
      if (braces.pop()) {
        push('punct', i, i + 1, '}$')
        i += 1
        template(i, false)
      } else {
        push('punct', i, i + 1)
        i += 1
      }
      continue
    }
    if (ID_START.test(c) || (c === '#' && ID_START.test(source[i + 1] ?? ''))) {
      const start = i
      i += 1
      while (i < source.length && ID_PART.test(source[i])) i += 1
      push('id', start, i)
      continue
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(source[i + 1] ?? ''))) {
      const start = i
      i += 1
      while (i < source.length) {
        if (/[\w.]/.test(source[i])) i += 1
        else if (
          /[+-]/.test(source[i]) &&
          /[eE]/.test(source[i - 1]) &&
          !/^0[xX]/.test(source.slice(start, i))
        )
          i += 1
        else break
      }
      push('lit', start, i)
      continue
    }
    if (c === '/' && regexAllowed()) {
      let k = i + 1
      let inClass = false
      while (k < source.length && source[k] !== '\n') {
        if (source[k] === '\\') k += 1
        else if (source[k] === '[') inClass = true
        else if (source[k] === ']') inClass = false
        else if (source[k] === '/' && !inClass) break
        k += 1
      }
      if (source[k] === '/') {
        k += 1
        while (k < source.length && /[a-z]/i.test(source[k])) k += 1
        push('lit', i, k)
        i = k
        continue
      }
    }
    const run = PUNCT_RUNS.find(
      (value) =>
        source.startsWith(value, i) && !(value === '?.' && /[0-9]/.test(source[i + 2] ?? ''))
    )
    const value = run ?? c
    push('punct', i, i + value.length, value)
    i += value.length
  }
  return out
}

const CLOSES = new Map([
  [')', '('],
  [']', '['],
  ['}', '{'],
  ['}$', '${']
])

function matchBrackets(toks: Tok[]): number[] {
  const pair = new Array<number>(toks.length).fill(-1)
  const stack: number[] = []
  toks.forEach((tok, k) => {
    if (tok.t !== 'punct') return
    if (tok.value === '(' || tok.value === '[' || tok.value === '{' || tok.value === '${') {
      stack.push(k)
      return
    }
    const opener = CLOSES.get(tok.value)
    if (!opener) return
    const open = stack.pop()
    if (open !== undefined && toks[open].value === opener) {
      pair[open] = k
      pair[k] = open
    }
  })
  return pair
}

function lookup(scope: Scope | null, name: string): Binding | null {
  for (let current = scope; current; current = current.parent) {
    const found = current.names.get(name)
    if (found) return found
  }
  return null
}

type Frame = { kind: 'block' | 'object' | 'class' | 'group'; at: number; restore: Scope | null }
/** A declaration list, or an expression or statement body that holds a scope until it ends. */
type Context = {
  kind: 'decl' | 'body'
  depth: number
  target: Scope
  restore: Scope | null
  start?: number
}

const OVERRUN = new Error('js-refs: analysis budget exceeded')

/**
 * A small scope analyzer for go-to-definition and rename. It does not build a syntax tree:
 * it walks tokens once, pre-scanning binding patterns, and resolves every reference against
 * its scope at the end so hoisted names work. It always terminates; on any surprise it
 * reports no bindings rather than partial ones.
 */
function analyze(source: string): Binding[] {
  const toks = lex(source)
  const n = toks.length
  const pair = matchBrackets(toks)
  const isNewline = (k: number): boolean => toks[k].t === 'punct' && toks[k].value === '\n'
  const next = new Array<number>(n + 1)
  next[n] = n
  for (let k = n - 1; k >= 0; k -= 1) next[k] = isNewline(k) ? next[k + 1] : k
  const prev = new Array<number>(n)
  for (let k = 0, last = -1; k < n; k += 1) {
    prev[k] = last
    if (!isNewline(k)) last = k
  }
  const sig = (k: number): number => next[Math.min(Math.max(k, 0), n)]
  const p = (k: number, value: string): boolean => toks[k]?.t === 'punct' && toks[k].value === value
  const w = (k: number, value?: string): boolean =>
    toks[k]?.t === 'id' && (value === undefined || toks[k].value === value)

  let budget = n * 24 + 256
  const tick = (): void => {
    budget -= 1
    if (budget < 0) throw OVERRUN
  }

  const root: Scope = { parent: null, fn: true, names: new Map() }
  const child = (parent: Scope, fn = false): Scope => ({ parent, fn, names: new Map() })
  let scope = root
  const bindings: Binding[] = []
  const uses: Array<{ scope: Scope; k: number; shorthand?: Shorthand }> = []
  const claimed = new Set<number>()
  const exported = new Set<number>()
  const skipTo = new Map<number, number>()
  const scopeAt = new Map<number, Scope>()
  const classAt = new Set<number>()
  const arrowAt = new Map<number, Scope>()
  const bodyless = new Set<number>()
  const frames: Frame[] = []
  const contexts: Context[] = []

  const declare = (target: Scope, k: number, shorthand?: Shorthand, fixed = false): void => {
    const tok = toks[k]
    claimed.add(k)
    if (RESERVED.has(tok.value) || tok.value.startsWith('#')) return
    const ref: Ref = { from: tok.from, to: tok.to, shorthand }
    const existing = target.names.get(tok.value)
    if (existing) {
      existing.refs.push(ref)
      return
    }
    const binding: Binding = { name: tok.value, refs: [ref], fixed }
    target.names.set(tok.value, binding)
    bindings.push(binding)
  }

  const continues = (before: number, after: number): boolean => {
    const a = toks[before]
    const b = toks[after]
    if (!a || !b) return false
    if (a.t === 'punct' && OPEN_ENDED.has(a.value)) return true
    if (a.t === 'id' && JOINING_WORDS.has(a.value)) return true
    if (b.t === 'punct' && LEADING.has(b.value)) return true
    return b.t === 'id' && ['in', 'of', 'instanceof', 'as', 'satisfies'].includes(b.value)
  }

  /** Index of the token that ends a type annotation starting at `start`. */
  const skipType = (start: number, opts: { body?: boolean; arrow?: boolean }): number => {
    let k = start
    let depth = 0
    let first = true
    while (k < n) {
      tick()
      const tok = toks[k]
      if (tok.t === 'punct') {
        const v = tok.value
        if (v === '\n') {
          if (depth === 0 && !first && !continues(prev[k], next[k])) return k
          k += 1
          continue
        }
        if (v === '(' || v === '[' || v === '{' || v === '${') {
          if (depth === 0 && v === '{' && opts.body && !first) {
            const before = toks[prev[k]]
            if (!(before?.t === 'punct' && TYPE_JOINERS.has(before.value))) return k
          }
          if (pair[k] <= k) return k
          k = pair[k] + 1
          first = false
          continue
        }
        if (CLOSES.has(v) || v === ';') return k
        if (v === '<') depth += 1
        else if (v === '>') {
          if (depth === 0) return k
          depth -= 1
        } else if (depth === 0 && (v === ',' || v === '=' || (v === '=>' && opts.arrow))) return k
      }
      first = false
      k += 1
    }
    return k
  }

  /** Index just past the `>` that closes the type parameters opening at `start`. */
  const skipAngles = (start: number): number => {
    let depth = 0
    for (let k = start; k < n; k += 1) {
      tick()
      if (p(k, '<')) depth += 1
      else if (p(k, '>')) {
        depth -= 1
        if (depth === 0) return k + 1
      } else if ((p(k, '(') || p(k, '[') || p(k, '{')) && pair[k] > k) k = pair[k]
      else if (p(k, ';') || (toks[k].t === 'punct' && CLOSES.has(toks[k].value))) break
    }
    return start + 1
  }

  /** Index of the next `,` at this level, or `end`, stepping over brackets. */
  const toComma = (start: number, end: number): number => {
    let k = start
    while (k < end) {
      tick()
      if (p(k, ',')) return k
      const tok = toks[k]
      if (tok.t === 'punct' && ['(', '[', '{', '${'].includes(tok.value) && pair[k] > k) {
        k = pair[k] + 1
        continue
      }
      k += 1
    }
    return end
  }

  /** Declares the names in the pattern at `start`; returns the index after it (and its type). */
  const pattern = (start: number, target: Scope, typed: boolean, fixed = false): number => {
    tick()
    let k = sig(start)
    if (p(k, '...')) k = sig(k + 1)
    if (w(k)) {
      declare(target, k, undefined, fixed)
      k += 1
    } else if ((p(k, '{') || p(k, '[')) && pair[k] > k) {
      const end = pair[k]
      if (p(k, '{')) objectPattern(k + 1, end, target)
      else arrayPattern(k + 1, end, target)
      k = end + 1
    } else {
      return k
    }
    if (!typed) return k
    let at = sig(k)
    if (
      (p(at, '?') || p(at, '!')) &&
      (p(sig(at + 1), ':') || p(sig(at + 1), ',') || p(sig(at + 1), ')'))
    ) {
      at = sig(at + 1)
    }
    if (!p(at, ':')) return k
    const end = skipType(at + 1, {})
    skipTo.set(at, end)
    return end
  }

  const objectPattern = (start: number, end: number, target: Scope): void => {
    let k = start
    while (k < end) {
      tick()
      const from = k
      k = sig(k)
      if (k >= end) return
      if (p(k, ',')) {
        k += 1
        continue
      }
      if (p(k, '...')) {
        k = pattern(k + 1, target, false)
      } else if (toks[k].t === 'id' || toks[k].t === 'str' || toks[k].t === 'lit') {
        const after = sig(k + 1)
        if (p(after, ':')) {
          if (w(k)) claimed.add(k)
          k = pattern(after + 1, target, false)
        } else if (w(k)) {
          declare(target, k, 'prop')
          k += 1
        } else {
          k += 1
        }
      } else if (p(k, '[') && pair[k] > k) {
        const after = sig(pair[k] + 1)
        k = p(after, ':') ? pattern(after + 1, target, false) : after
      }
      k = toComma(k, end)
      if (k <= from) k = from + 1
    }
  }

  const arrayPattern = (start: number, end: number, target: Scope): void => {
    let k = start
    while (k < end) {
      tick()
      const from = k
      k = sig(k)
      if (k >= end) return
      if (p(k, ',')) {
        k += 1
        continue
      }
      k = toComma(pattern(k, target, false), end)
      if (k <= from) k = from + 1
    }
  }

  const params = (start: number, end: number, fnScope: Scope): void => {
    let k = start
    while (k < end) {
      tick()
      const from = k
      k = sig(k)
      if (k >= end) return
      if (p(k, ',')) {
        k += 1
        continue
      }
      let property = false
      while (
        w(k) &&
        PARAM_MODIFIERS.has(toks[k].value) &&
        (w(sig(k + 1)) || p(sig(k + 1), '{') || p(sig(k + 1), '['))
      ) {
        claimed.add(k)
        property = true
        k = sig(k + 1)
      }
      if (w(k, 'this')) claimed.add(k)
      // A parameter property is also a class field, so renaming it would rename the field.
      k = toComma(pattern(k, fnScope, true, property), end)
      if (k <= from) k = from + 1
    }
  }

  /** Type parameters, parameters, return type, and body of a function whose `(` is near `start`. */
  const header = (start: number, fnScope: Scope): void => {
    let k = sig(start)
    if (p(k, '<')) {
      const end = skipAngles(k)
      skipTo.set(k, end)
      k = sig(end)
    }
    if (!p(k, '(') || pair[k] < k) return
    scopeAt.set(k, fnScope)
    params(k + 1, pair[k], fnScope)
    k = sig(pair[k] + 1)
    if (p(k, ':')) {
      const end = skipType(k + 1, { body: true })
      skipTo.set(k, end)
      k = sig(end)
    }
    if (p(k, '{')) scopeAt.set(k, fnScope)
  }

  const arrowParams = (open: number): boolean => {
    const close = pair[open]
    if (close < open) return false
    const after = sig(close + 1)
    let arrow = after
    if (p(after, ':')) arrow = sig(skipType(after + 1, { arrow: true }))
    if (!p(arrow, '=>')) return false
    if (arrow !== after) skipTo.set(after, arrow)
    const fnScope = child(scope, true)
    scopeAt.set(open, fnScope)
    params(open + 1, close, fnScope)
    arrowAt.set(arrow, fnScope)
    return true
  }

  const inExpression = (k: number): boolean => {
    let before = prev[k]
    if (w(before, 'async')) before = prev[before]
    const tok = toks[before]
    if (!tok) return false
    if (tok.t === 'punct') return !['{', '}', ';', ')', '}$'].includes(tok.value)
    return tok.t === 'id' && EXPR_WORDS.has(tok.value)
  }

  const isBlock = (k: number): boolean => {
    const before = prev[k]
    if (before < 0) return true
    const tok = toks[before]
    const top = frames[frames.length - 1]
    if (tok.t === 'punct') {
      if (tok.value === '{') return top?.kind === 'block'
      return [';', '}', ')', '=>'].includes(tok.value)
    }
    if (tok.t === 'id') {
      if (BLOCK_AFTER.has(tok.value)) return true
      if (tok.value === 'static' && top?.kind === 'class') return true
      if (EXPR_WORDS.has(tok.value)) return false
    }
    return k - before > 1
  }

  const memberStart = (k: number, hops = 0): boolean => {
    const before = prev[k]
    if (before < 0) return true
    const tok = toks[before]
    if (tok.t === 'punct' && ['{', ';', '}'].includes(tok.value)) return true
    const modifier =
      (tok.t === 'id' && MEMBER_MODIFIERS.has(tok.value)) ||
      (tok.t === 'punct' && tok.value === '*')
    if (modifier && hops < 6 && memberStart(before, hops + 1)) return true
    return k - before > 1 && !continues(before, k)
  }

  const keyStart = (k: number, hops = 0): boolean => {
    const before = prev[k]
    const tok = toks[before]
    if (!tok) return false
    if (tok.t === 'punct' && ['{', ',', ';'].includes(tok.value)) return true
    const modifier =
      (tok.t === 'id' && OBJECT_MODIFIERS.has(tok.value)) ||
      (tok.t === 'punct' && tok.value === '*')
    return modifier && hops < 4 && keyStart(before, hops + 1)
  }

  const endContexts = (depth: number, bodiesOnly = false): void => {
    while (contexts.length > 0) {
      const top = contexts[contexts.length - 1]
      if (top.depth < depth || (bodiesOnly && top.kind !== 'body')) return
      contexts.pop()
      if (top.restore) scope = top.restore
    }
  }

  const member = (k: number): void => {
    const after = sig(k + 1)
    const tok = toks[after]
    if (
      MEMBER_MODIFIERS.has(toks[k].value) &&
      tok &&
      (tok.t !== 'punct' || tok.value === '[' || tok.value === '*')
    ) {
      return
    }
    if (p(after, '(') || p(after, '<')) {
      header(after, child(scope, true))
      return
    }
    let at = after
    if (p(at, '?') || p(at, '!')) at = sig(at + 1)
    if (p(at, ':')) skipTo.set(at, skipType(at + 1, {}))
  }

  /** Handles an identifier in key position; false when it is an ordinary expression. */
  const key = (k: number): boolean => {
    const after = sig(k + 1)
    const tok = toks[after]
    if (
      OBJECT_MODIFIERS.has(toks[k].value) &&
      tok &&
      (tok.t !== 'punct' || tok.value === '[' || tok.value === '*')
    ) {
      return true
    }
    if (p(after, '(') || p(after, '<')) {
      header(after, child(scope, true))
      return true
    }
    if (p(after, ':') || (p(after, '?') && p(sig(after + 1), ':'))) return true
    if (!tok || p(after, ',') || p(after, '}') || p(after, '=') || p(after, ';')) {
      uses.push({ scope, k, shorthand: 'prop' })
      return true
    }
    return false
  }

  /** Whether the tokens after a `,` in a declaration list are another declarator. */
  const declarator = (start: number): boolean => {
    const k = sig(start)
    if ((p(k, '{') || p(k, '[')) && pair[k] > k) {
      const after = sig(pair[k] + 1)
      return p(after, '=') || p(after, ':') || w(after, 'of') || w(after, 'in')
    }
    if (!w(k)) return false
    if (k + 1 >= n || isNewline(k + 1)) return true
    const after = toks[k + 1]
    if (after.t === 'id') return after.value === 'of' || after.value === 'in'
    return (
      after.t === 'punct' && ['=', ',', ';', ':', '!', '?', ')', '}', ']'].includes(after.value)
    )
  }

  const declaration = (k: number): void => {
    let target = scope
    if (toks[k].value === 'var') while (!target.fn && target.parent) target = target.parent
    contexts.push({ kind: 'decl', depth: frames.length, target, restore: null })
    pattern(k + 1, target, true)
  }

  const fn = (k: number): void => {
    let at = sig(k + 1)
    if (p(at, '*')) at = sig(at + 1)
    const fnScope = child(scope, true)
    if (w(at)) {
      declare(inExpression(k) ? fnScope : scope, at)
      at = sig(at + 1)
    }
    header(at, fnScope)
  }

  const cls = (k: number): void => {
    let at = sig(k + 1)
    const body = child(scope)
    if (w(at) && !w(at, 'extends') && !w(at, 'implements')) {
      declare(inExpression(k) ? body : scope, at)
      at = sig(at + 1)
    }
    if (p(at, '<')) {
      const end = skipAngles(at)
      skipTo.set(at, end)
      at = end
    }
    while (at < n) {
      tick()
      if (p(at, '{')) {
        scopeAt.set(at, body)
        classAt.add(at)
        return
      }
      if (p(at, ';') || (toks[at].t === 'punct' && CLOSES.has(toks[at].value))) return
      if ((p(at, '(') || p(at, '[') || p(at, '${')) && pair[at] > at) at = pair[at] + 1
      else at += 1
    }
  }

  const importClause = (k: number): number => {
    let at = sig(k + 1)
    if (w(at, 'type') && (w(sig(at + 1)) || p(sig(at + 1), '{') || p(sig(at + 1), '*'))) {
      at = sig(at + 1)
    }
    while (at < n) {
      tick()
      if (w(at, 'from')) break
      if (w(at)) {
        declare(scope, at)
        at = sig(at + 1)
      } else if (p(at, ',')) {
        at = sig(at + 1)
      } else if (p(at, '*')) {
        at = sig(at + 1)
        if (w(at, 'as')) at = sig(at + 1)
      } else if (p(at, '{') && pair[at] > at) {
        for (let item = at + 1; item < pair[at]; item += 1) {
          tick()
          if (!w(item) && toks[item].t !== 'str') continue
          const after = sig(item + 1)
          if (w(item, 'type') && (w(after) || toks[after]?.t === 'str') && !w(after, 'as')) continue
          if (w(after, 'as')) {
            const local = sig(after + 1)
            if (w(local) && local < pair[at]) declare(scope, local)
            item = local
          } else if (w(item)) {
            declare(scope, item, 'import')
          }
        }
        at = sig(pair[at] + 1)
      } else {
        break
      }
    }
    return Math.max(at, k + 1)
  }

  const exportClause = (k: number): number => {
    let at = sig(k + 1)
    if (w(at, 'type') && p(sig(at + 1), '{')) at = sig(at + 1)
    if (!p(at, '{') || pair[at] < at) return k + 1
    const after = sig(pair[at] + 1)
    if (w(after, 'from')) return after
    for (let item = at + 1; item < pair[at]; item += 1) {
      tick()
      if (!w(item)) continue
      const alias = sig(item + 1)
      if (w(alias, 'as')) {
        claimed.add(alias)
        if (sig(alias + 1) < pair[at]) claimed.add(sig(alias + 1))
        item = sig(alias + 1)
      } else {
        exported.add(item)
      }
    }
    return k + 1
  }

  const inForHead = (): boolean => {
    const top = frames[frames.length - 1]
    if (!top || !p(top.at, '(')) return false
    const before = prev[top.at]
    return w(before, 'for') || (w(before, 'await') && w(prev[before], 'for'))
  }

  const ident = (k: number): number => {
    const tok = toks[k]
    if (claimed.has(k)) return k + 1
    if (exported.has(k)) {
      uses.push({ scope, k, shorthand: 'export' })
      return k + 1
    }
    if (p(prev[k], '.') || p(prev[k], '?.')) return k + 1
    const top = frames[frames.length - 1]
    if (top?.kind === 'class' && memberStart(k)) {
      member(k)
      return k + 1
    }
    if (top?.kind === 'object' && keyStart(k) && key(k)) return k + 1
    const after = sig(k + 1)
    switch (tok.value) {
      case 'function':
        fn(k)
        return k + 1
      case 'class':
        cls(k)
        return k + 1
      case 'const':
      case 'let':
      case 'var':
        if (!w(prev[k], 'as')) declaration(k)
        return k + 1
      case 'catch':
        if (p(after, '(') && pair[after] > after) {
          const catchScope = child(scope)
          scopeAt.set(after, catchScope)
          pattern(after + 1, catchScope, true)
          const body = sig(pair[after] + 1)
          if (p(body, '{')) scopeAt.set(body, catchScope)
        }
        return k + 1
      case 'for': {
        const open = w(after, 'await') ? sig(after + 1) : after
        if (p(open, '(') && pair[open] > open) {
          const head = child(scope)
          scopeAt.set(open, head)
          const body = sig(pair[open] + 1)
          if (p(body, '{')) scopeAt.set(body, child(head))
          else bodyless.add(open)
        }
        return k + 1
      }
      case 'import':
        if (p(after, '(') || p(after, '.')) break
        return importClause(k)
      case 'export':
        return exportClause(k)
      case 'in':
      case 'of': {
        const context = contexts[contexts.length - 1]
        if (context?.kind === 'decl' && context.depth === frames.length && inForHead()) {
          contexts.pop()
        }
        return k + 1
      }
    }
    if (p(after, '=>')) {
      const fnScope = child(scope, true)
      declare(fnScope, k)
      arrowAt.set(after, fnScope)
      return k + 1
    }
    uses.push({ scope, k })
    return k + 1
  }

  const open = (k: number): void => {
    const v = toks[k].value
    if (v === '(' && !scopeAt.has(k)) arrowParams(k)
    const known = scopeAt.get(k)
    if (known) {
      const kind = classAt.has(k) ? 'class' : v === '{' ? 'block' : 'group'
      frames.push({ kind, at: k, restore: scope })
      scope = known
      return
    }
    if (v !== '{') {
      frames.push({ kind: 'group', at: k, restore: null })
      return
    }
    if (isBlock(k)) {
      frames.push({ kind: 'block', at: k, restore: scope })
      scope = child(scope)
    } else {
      frames.push({ kind: 'object', at: k, restore: null })
    }
  }

  const punct = (k: number): void => {
    const v = toks[k].value
    if (v === '\n') {
      const top = contexts[contexts.length - 1]
      if (
        top &&
        top.depth >= frames.length &&
        (top.start === undefined || prev[k] > top.start) &&
        !continues(prev[k], next[k])
      ) {
        endContexts(frames.length)
      }
      return
    }
    if (v === ';') {
      endContexts(frames.length)
      return
    }
    if (v === ',') {
      endContexts(frames.length, true)
      const top = contexts[contexts.length - 1]
      if (top?.kind === 'decl' && top.depth === frames.length && declarator(k + 1)) {
        pattern(k + 1, top.target, true)
      }
      return
    }
    if (v === '(' || v === '[' || v === '{' || v === '${') {
      open(k)
      return
    }
    if (CLOSES.has(v)) {
      endContexts(frames.length)
      const frame = frames.pop()
      if (frame && bodyless.has(frame.at)) {
        // A `for` head keeps its scope through a body without braces.
        contexts.push({
          kind: 'body',
          depth: frames.length,
          target: scope,
          restore: frame.restore,
          start: k
        })
      } else if (frame?.restore) {
        scope = frame.restore
      }
      return
    }
    if (v === '=>') {
      const fnScope = arrowAt.get(k)
      const body = sig(k + 1)
      if (!fnScope || scopeAt.has(body)) return
      if (p(body, '{')) {
        scopeAt.set(body, fnScope)
      } else {
        contexts.push({ kind: 'body', depth: frames.length, target: fnScope, restore: scope })
        scope = fnScope
      }
    }
  }

  try {
    let k = 0
    while (k < n) {
      tick()
      const jump = skipTo.get(k)
      if (jump !== undefined && jump > k) {
        k = jump
        continue
      }
      const tok = toks[k]
      if (tok.t === 'id') {
        k = Math.max(ident(k), k + 1)
        continue
      }
      if (tok.t === 'punct') punct(k)
      k += 1
    }
  } catch (cause) {
    if (cause === OVERRUN || cause instanceof RangeError) return []
    throw cause
  }

  for (const use of uses) {
    const tok = toks[use.k]
    lookup(use.scope, tok.value)?.refs.push({
      from: tok.from,
      to: tok.to,
      shorthand: use.shorthand
    })
  }
  return bindings
}

function bindingFor(source: string, offset: number): Binding | null {
  const bindings = analyze(source)
  const inside = (ref: Ref): boolean => offset >= ref.from && offset < ref.to
  const touching = (ref: Ref): boolean => offset >= ref.from && offset <= ref.to
  return (
    bindings.find((binding) => binding.refs.some(inside)) ??
    bindings.find((binding) => binding.refs.some(touching)) ??
    null
  )
}

function isIdent(name: string): boolean {
  return /^[\p{ID_Start}$_][\p{ID_Continue}$\u200c\u200d]*$/u.test(name) && !RESERVED.has(name)
}

export function definitionAt(source: string, offset: number): Span | null {
  const ref = bindingFor(source, offset)?.refs[0]
  return ref ? { from: ref.from, to: ref.to } : null
}

export function renameAt(source: string, offset: number, nextName: string): string | null {
  if (!isIdent(nextName)) return null
  const binding = bindingFor(source, offset)
  if (!binding || binding.fixed) return null
  const refs = [...binding.refs].sort((a, b) => b.from - a.from)
  let out = source
  for (const ref of refs) {
    const text =
      ref.shorthand === 'prop'
        ? `${binding.name}: ${nextName}`
        : ref.shorthand === 'import'
          ? `${binding.name} as ${nextName}`
          : ref.shorthand === 'export'
            ? `${nextName} as ${binding.name}`
            : nextName
    out = `${out.slice(0, ref.from)}${text}${out.slice(ref.to)}`
  }
  return out
}

export function importSpecAt(source: string, offset: number): string | null {
  const toks = lex(source).filter((tok) => !(tok.t === 'punct' && tok.value === '\n'))
  const index = toks.findIndex((tok) => tok.t === 'str' && offset >= tok.from && offset <= tok.to)
  if (index < 0) return null
  const before = toks
    .slice(Math.max(0, index - 3), index)
    .map((tok) => tok.value)
    .join('')
  if (!/(?:\$csv\(|\$json\(|require\(|import\(?|from)$/.test(before)) return null
  return toks[index].value
}
