import { children, isFunctionNode, signatureParams, type Analysis, type Node } from './infer'
import { describe } from './shapes'

export type Signature = {
  /** The whole signature, e.g. `where(col | match | test, value?) → $Table`. */
  text: string
  /** Where each parameter sits in `text`. */
  params: Array<{ from: number; to: number }>
  /** The parameter the caret is on, or -1 when it is past the last one. */
  active: number
  info?: string
  /** Where the call's `(` is, to anchor a tooltip. */
  at: number
}

function build(name: string, params: string[], tail: string): Pick<Signature, 'text' | 'params'> {
  let text = `${name}(`
  const ranges: Signature['params'] = []
  params.forEach((param, index) => {
    if (index > 0) text += ', '
    ranges.push({ from: text.length, to: text.length + param.length })
    text += param
  })
  return { text: `${text})${tail}`, params: ranges }
}

/** The argument list the caret is typing in, not looking through a function body. */
function enclosingArgs(analysis: Analysis, pos: number): Node | null {
  for (let node: Node | null = analysis.tree.resolveInner(pos, -1); node; node = node.parent) {
    if (node.name === 'ArgList') {
      const open = node.firstChild
      const close = node.lastChild
      const closed = close?.name === ')' && close !== open
      if (open && pos > open.from && (!closed || pos <= close.from)) return node
    }
    if (isFunctionNode(node) || node.name === 'Block') return null
  }
  return null
}

/** The signature of the call the caret is inside, with the argument it is on. */
export function signatureAt(analysis: Analysis, pos: number): Signature | null {
  const list = enclosingArgs(analysis, pos)
  const call = list?.parent
  if (!list || !call) return null
  const target = analysis.callTarget(call)
  if (!target) return null
  let built: Pick<Signature, 'text' | 'params'> | null = null
  let info: string | undefined
  if (target.doc || target.native) {
    const detail = (target.doc ?? target.native)?.detail ?? ''
    const params = signatureParams(detail)
    if (!params) return null
    const close = detail.indexOf(')', detail.lastIndexOf(params[params.length - 1] ?? '('))
    built = build(target.name, params, detail.slice(close + 1))
    info = (target.doc ?? target.native)?.info
  } else if (target.fn) {
    const name = target.name || target.fn.name || 'function'
    built = build(name, target.fn.params, ` → ${describe(target.fn.returns, 1)}`)
    info = target.fn.info
  }
  if (!built || built.params.length === 0) return null
  let index = 0
  for (const child of children(list)) {
    if (child.name === ',' && child.to <= pos) index += 1
  }
  const last = built.params.length - 1
  const lastText = built.text.slice(built.params[last].from, built.params[last].to)
  const rest =
    lastText.startsWith('...') || target.doc?.args?.[target.doc.args.length - 1] === 'columns'
  const active = index <= last ? index : rest ? last : -1
  return { ...built, active, at: list.from, ...(info ? { info } : {}) }
}
