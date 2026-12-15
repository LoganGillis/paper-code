import { describe, expect, it } from 'vitest'
import { getSchema } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { EditorState, TextSelection, type Transaction } from '@tiptap/pm/state'
import { duplicateCaretBlock, headingToText, moveCaretBlock } from '@/lib/block-shortcuts'
import { richSchemaExtensions } from '@/lib/md-schema'

const schema = getSchema([StarterKit, ...richSchemaExtensions()])

function state(content: unknown[], caret: number): EditorState {
  const doc = schema.nodeFromJSON({ type: 'doc', content })
  return EditorState.create({ doc, selection: TextSelection.create(doc, caret) })
}
const run = (
  s: EditorState,
  command: (state: EditorState, dispatch: (tr: Transaction) => void) => boolean
): EditorState => {
  let next = s
  command(s, (tr) => {
    next = s.apply(tr)
  })
  return next
}
const heading = { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Title' }] }
const para = (text: string): unknown => ({ type: 'paragraph', content: [{ type: 'text', text }] })

describe('block shortcuts', () => {
  it('turns a heading into text on Backspace at its start only', () => {
    expect(run(state([heading], 1), headingToText).doc.firstChild?.type.name).toBe('paragraph')
    expect(headingToText(state([heading], 3), () => undefined)).toBe(false)
  })

  it('moves and duplicates the block at the caret', () => {
    const s = state([para('a'), para('b')], 1)
    expect(run(s, moveCaretBlock(1)).doc.textContent).toBe('ba')
    expect(run(s, duplicateCaretBlock).doc.textContent).toBe('aab')
  })
})
