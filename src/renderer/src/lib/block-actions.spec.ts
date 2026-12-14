import { describe, expect, it } from 'vitest'
import { getSchema } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { EditorState, TextSelection } from '@tiptap/pm/state'
import {
  blockAt,
  blockColor,
  caretBlock,
  colorBlock,
  deleteBlock,
  duplicateBlock,
  kindOf,
  lineBelow,
  moveBlock,
  turnInto
} from '@/lib/block-actions'
import { richSchemaExtensions } from '@/lib/md-schema'
import { TextColor } from '@/lib/markdown-marks'

const schema = getSchema([StarterKit, ...richSchemaExtensions(), TextColor])
type Json = Record<string, unknown>
const p = (text?: string): Json =>
  text ? { type: 'paragraph', content: [{ type: 'text', text }] } : { type: 'paragraph' }
const h = (level: number, text: string): Json => ({
  type: 'heading',
  attrs: { level },
  content: [{ type: 'text', text }]
})
const bullets = (...items: string[]): Json => ({
  type: 'bulletList',
  content: items.map((text) => ({ type: 'listItem', content: [p(text)] }))
})

/** A state with the caret at the end of the textblock whose text is `marker`. */
function at(content: Json[], marker: string): EditorState {
  const doc = schema.nodeFromJSON({ type: 'doc', content })
  let caret = -1
  doc.descendants((node, pos) => {
    if (caret >= 0) return false
    if (node.isTextblock && node.textContent === marker) {
      caret = pos + 1 + node.content.size
      return false
    }
    return true
  })
  if (caret < 0) throw new Error(`no ${marker}`)
  return EditorState.create({ doc, selection: TextSelection.create(doc, caret) })
}

const texts = (state: EditorState): string[] => {
  const out: string[] = []
  state.doc.descendants((node) => {
    if (node.isTextblock) out.push(node.textContent)
    return !node.isTextblock
  })
  return out
}
const types = (state: EditorState): string[] => {
  const out: string[] = []
  state.doc.forEach((node) => out.push(node.type.name))
  return out
}

describe('blockAt', () => {
  it('finds top-level blocks, list items, and blocks in columns and toggles', () => {
    const state = at(
      [
        p('top'),
        bullets('one', 'two'),
        {
          type: 'columns',
          content: [
            { type: 'column', content: [p('left')] },
            { type: 'column', content: [p('right')] }
          ]
        },
        {
          type: 'details',
          attrs: { open: true },
          content: [
            { type: 'detailsSummary', content: [{ type: 'text', text: 'sum' }] },
            { type: 'detailsContent', content: [p('inside')] }
          ]
        }
      ],
      'top'
    )
    const find = (marker: string): string => {
      const s = at(state.doc.toJSON().content as Json[], marker)
      const target = caretBlock(s)!
      return `${target.node.type.name}:${target.node.textContent}`
    }
    expect(find('top')).toBe('paragraph:top')
    expect(find('two')).toBe('listItem:two')
    expect(find('right')).toBe('paragraph:right')
    expect(find('sum')).toBe('details:suminside')
    expect(find('inside')).toBe('paragraph:inside')
    expect(blockAt(state.doc, 0)?.node.type.name).toBe('paragraph')
  })
})

describe('moving, duplicating, deleting', () => {
  it('moves a block up and down and keeps the caret in it', () => {
    const state = at([p('a'), p('b'), p('c')], 'b')
    const up = state.apply(moveBlock(state, caretBlock(state)!, -1)!)
    expect(texts(up)).toEqual(['b', 'a', 'c'])
    expect(up.selection.$from.parent.textContent).toBe('b')
    const down = up.apply(moveBlock(up, caretBlock(up)!, 1)!)
    expect(texts(down)).toEqual(['a', 'b', 'c'])
    expect(moveBlock(state, caretBlock(at([p('a'), p('b')], 'a'))!, -1)).toBeNull()
  })

  it('moves list items within their list', () => {
    const state = at([bullets('one', 'two', 'three')], 'three')
    const next = state.apply(moveBlock(state, caretBlock(state)!, -1)!)
    expect(texts(next)).toEqual(['one', 'three', 'two'])
  })

  it('duplicates below and deletes, leaving an empty line or dropping an emptied list', () => {
    const state = at([p('a'), bullets('only')], 'a')
    const copied = state.apply(duplicateBlock(state, caretBlock(state)!))
    expect(texts(copied)).toEqual(['a', 'a', 'only'])
    const item = at([p('a'), bullets('only')], 'only')
    expect(types(item.apply(deleteBlock(item, caretBlock(item)!)))).toEqual(['paragraph'])
    const lone = at([p('a')], 'a')
    const cleared = lone.apply(deleteBlock(lone, caretBlock(lone)!))
    expect(cleared.doc.toJSON()).toEqual({ type: 'doc', content: [{ type: 'paragraph' }] })
  })

  it('adds a line below, inside the list for an item', () => {
    const state = at([bullets('one')], 'one')
    const next = state.apply(lineBelow(state, caretBlock(state)!, '/'))
    expect(texts(next)).toEqual(['one', '/'])
    expect(types(next)).toEqual(['bulletList'])
    expect(next.selection.$from.parent.textContent).toBe('/')
  })
})

describe('turnInto', () => {
  it('turns a paragraph into a heading, a to-do, a toggle, and code', () => {
    const state = at([p('hello')], 'hello')
    const target = caretBlock(state)!
    expect(kindOf(state, target)).toBe('paragraph')
    expect(state.apply(turnInto(state, target, 'heading2')!).doc.firstChild?.attrs.level).toBe(2)
    expect(types(state.apply(turnInto(state, target, 'taskList')!))).toEqual(['taskList'])
    const toggle = state.apply(turnInto(state, target, 'toggle')!)
    expect(toggle.doc.firstChild?.type.name).toBe('details')
    expect(toggle.doc.firstChild?.firstChild?.textContent).toBe('hello')
    expect(types(state.apply(turnInto(state, target, 'codeBlock')!))).toEqual(['codeBlock'])
    expect(turnInto(state, target, 'paragraph')).toBeNull()
  })

  it('takes one item out of its list, keeping the items around it in lists', () => {
    const state = at([bullets('one', 'two', 'three')], 'two')
    const next = state.apply(turnInto(state, caretBlock(state)!, 'heading1')!)
    expect(types(next)).toEqual(['bulletList', 'heading', 'bulletList'])
    expect(texts(next)).toEqual(['one', 'two', 'three'])
    expect(next.selection.$from.parent.type.name).toBe('heading')
  })

  it('keeps a toggle’s body when it becomes text', () => {
    const state = at(
      [
        {
          type: 'details',
          attrs: { open: true },
          content: [
            { type: 'detailsSummary', content: [{ type: 'text', text: 'title' }] },
            { type: 'detailsContent', content: [p('body')] }
          ]
        }
      ],
      'title'
    )
    const next = state.apply(turnInto(state, caretBlock(state)!, 'paragraph')!)
    expect(texts(next)).toEqual(['title', 'body'])
  })

  it('does nothing for blocks without text, like a divider', () => {
    const doc = schema.nodeFromJSON({ type: 'doc', content: [{ type: 'horizontalRule' }, p('x')] })
    const state = EditorState.create({ doc })
    const target = blockAt(doc, 0)!
    expect(target.node.type.name).toBe('horizontalRule')
    expect(turnInto(state, target, 'heading1')).toBeNull()
  })
})

describe('colorBlock', () => {
  it('colours all the text in a block and reads it back', () => {
    const state = at([h(2, 'title')], 'title')
    const target = caretBlock(state)!
    const next = state.apply(colorBlock(state, target, 'textColor', 'oklch(0.48 0.1 12)')!)
    expect(blockColor(next.doc.firstChild!, 'textColor')).toBe('oklch(0.48 0.1 12)')
    const cleared = next.apply(colorBlock(next, caretBlock(next)!, 'textColor', '')!)
    expect(blockColor(cleared.doc.firstChild!, 'textColor')).toBe('')
  })
})
