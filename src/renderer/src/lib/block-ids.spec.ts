import { describe, expect, it } from 'vitest'
import { Schema, type Node as PMNode } from '@tiptap/pm/model'
import { EditorState } from '@tiptap/pm/state'
import { duplicateBlockIds, fixDuplicateBlockIds, uniqueBlockIdsPlugin } from '@/lib/block-ids'

const schema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: { group: 'block', content: 'text*' },
    runnableCode: {
      group: 'block',
      content: 'text*',
      attrs: { blockId: { default: null }, language: { default: 'javascript' } }
    },
    text: {}
  }
})

function block(blockId: string | null, text: string): PMNode {
  return schema.nodes.runnableCode.create({ blockId }, schema.text(text))
}

function ids(doc: PMNode): Array<[string, string | null]> {
  const found: Array<[string, string | null]> = []
  doc.forEach((node) => {
    if (node.type.name === 'runnableCode') found.push([node.textContent, node.attrs.blockId])
  })
  return found
}

function stateWith(...blocks: PMNode[]): EditorState {
  let count = 0
  return EditorState.create({
    doc: schema.nodes.doc.create(null, blocks),
    plugins: [uniqueBlockIdsPlugin(() => `fresh-${++count}`)]
  })
}

describe('unique block ids', () => {
  it('gives a copy pasted after the original a new id', () => {
    const state = stateWith(block('b1', 'original'))
    const next = state.apply(state.tr.insert(state.doc.content.size, block('b1', 'copy')))
    expect(ids(next.doc)).toEqual([
      ['original', 'b1'],
      ['copy', 'fresh-1']
    ])
  })

  it('keeps the id on the original when the copy lands before it', () => {
    const state = stateWith(block('b1', 'original'))
    const next = state.apply(state.tr.insert(0, block('b1', 'copy')))
    expect(ids(next.doc)).toEqual([
      ['copy', 'fresh-1'],
      ['original', 'b1']
    ])
  })

  it('leaves blocks without ids and unique ids alone', () => {
    const state = stateWith(block('b1', 'one'), block(null, 'two'))
    const next = state.apply(state.tr.insert(state.doc.content.size, block(null, 'three')))
    expect(ids(next.doc)).toEqual([
      ['one', 'b1'],
      ['two', null],
      ['three', null]
    ])
  })

  it('fixes ids that were already repeated in a stored doc', () => {
    const state = EditorState.create({
      doc: schema.nodes.doc.create(null, [block('b1', 'a'), block('b1', 'b'), block('b1', 'c')])
    })
    expect(duplicateBlockIds(state.doc)).toHaveLength(2)
    const fix = fixDuplicateBlockIds(state, undefined, () => 'new')
    expect(fix && ids(state.apply(fix).doc).map(([, id]) => id)).toEqual(['b1', 'new', 'new'])
    expect(fixDuplicateBlockIds(stateWith(block('x', 'only')))).toBeNull()
  })
})
