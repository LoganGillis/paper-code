import { describe, expect, it } from 'vitest'
import { getSchema } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { EditorState, TextSelection, type Transaction } from '@tiptap/pm/state'
import { breakInCell, exitCallout, removeEmptyColumn, unwrapCallout } from '@/lib/block-keys'
import { richSchemaExtensions } from '@/lib/md-schema'

const schema = getSchema([StarterKit, ...richSchemaExtensions()])
type Json = Record<string, unknown>
const p = (text?: string): Json =>
  text ? { type: 'paragraph', content: [{ type: 'text', text }] } : { type: 'paragraph' }

/** A state with the caret at the start of the textblock holding `marker` (or the nth empty one). */
function stateAt(content: Json[], find: (text: string, index: number) => boolean): EditorState {
  const doc = schema.nodeFromJSON({ type: 'doc', content })
  let caret = -1
  let index = 0
  doc.descendants((node, pos) => {
    if (caret >= 0) return false
    if (node.isTextblock) {
      if (find(node.textContent, index)) caret = pos + 1
      index += 1
      return false
    }
    return true
  })
  return EditorState.create({ doc, selection: TextSelection.create(doc, caret) })
}

function apply(
  state: EditorState,
  command: (state: EditorState, dispatch: (tr: Transaction) => void) => boolean
): { ok: boolean; doc: Json; state: EditorState } {
  let next = state
  const ok = command(state, (tr) => {
    next = state.apply(tr)
  })
  return { ok, doc: next.doc.toJSON() as Json, state: next }
}

describe('callout keys', () => {
  it('backspace at the start of a callout turns it back into blocks', () => {
    const state = stateAt(
      [p('before'), { type: 'callout', attrs: { kind: 'tip' }, content: [p('one'), p('two')] }],
      (text) => text === 'one'
    )
    const result = apply(state, unwrapCallout)
    expect(result.ok).toBe(true)
    expect(result.doc).toEqual({ type: 'doc', content: [p('before'), p('one'), p('two')] })
    expect(result.state.selection.$from.parent.textContent).toBe('one')
  })

  it('backspace elsewhere in a callout is left alone', () => {
    const state = stateAt(
      [{ type: 'callout', content: [p('one'), p('two')] }],
      (text) => text === 'two'
    )
    expect(apply(state, unwrapCallout).ok).toBe(false)
  })

  it('enter on an empty last line leaves the callout', () => {
    const state = stateAt(
      [{ type: 'callout', attrs: { kind: 'note' }, content: [p('body'), p()] }, p('after')],
      (text) => text === ''
    )
    const result = apply(state, exitCallout)
    expect(result.ok).toBe(true)
    expect(result.doc).toEqual({
      type: 'doc',
      content: [{ type: 'callout', attrs: { kind: 'note' }, content: [p('body')] }, p(), p('after')]
    })
    expect(result.state.selection.$from.depth).toBe(1)
  })

  it('enter on the only empty line stays inside', () => {
    const state = stateAt([{ type: 'callout', content: [p()] }], () => true)
    expect(apply(state, exitCallout).ok).toBe(false)
  })
})

describe('column keys', () => {
  const columns = (...cols: Json[][]): Json => ({
    type: 'columns',
    content: cols.map((content) => ({ type: 'column', content }))
  })

  it('backspace in an empty column removes it', () => {
    const state = stateAt([columns([p('a')], [p()], [p('c')])], (text) => text === '')
    const result = apply(state, removeEmptyColumn)
    expect(result.ok).toBe(true)
    expect(result.doc).toEqual({ type: 'doc', content: [columns([p('a')], [p('c')])] })
  })

  it('the last column left is unwrapped', () => {
    const state = stateAt([p('x'), columns([p('a'), p('b')], [p()])], (text) => text === '')
    const result = apply(state, removeEmptyColumn)
    expect(result.doc).toEqual({ type: 'doc', content: [p('x'), p('a'), p('b')] })
  })

  it('a column with text is kept', () => {
    const state = stateAt([columns([p('a')], [p('b')])], (text) => text === 'b')
    expect(apply(state, removeEmptyColumn).ok).toBe(false)
  })
})

describe('table keys', () => {
  it('enter in a cell adds a line break', () => {
    const table = {
      type: 'table',
      content: [
        { type: 'tableRow', content: [{ type: 'tableHeader', content: [p('h')] }] },
        { type: 'tableRow', content: [{ type: 'tableCell', content: [p('c')] }] }
      ]
    }
    const state = stateAt([table], (text) => text === 'c')
    const result = apply(state, breakInCell)
    expect(result.ok).toBe(true)
    expect(JSON.stringify(result.doc)).toContain('hardBreak')
    expect(
      apply(
        stateAt([p('x')], () => true),
        breakInCell
      ).ok
    ).toBe(false)
  })
})
