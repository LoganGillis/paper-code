import { describe, expect, it } from 'vitest'
import { getSchema } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { Slice, type DOMOutputSpec, type Mark, type TagParseRule } from '@tiptap/pm/model'
import {
  HIGHLIGHT_COLORS,
  TEXT_COLORS,
  cleanPastedSlice,
  docProblem,
  loadDoc,
  sanitizeDoc,
  withoutBlockIds
} from '@/lib/markdown-doc'
import { HighlightColor, TextColor } from '@/lib/markdown-marks'

const schema = getSchema([StarterKit, TextColor, HighlightColor])

function paragraph(text: string, marks: object[] = []): object {
  return { type: 'paragraph', content: [{ type: 'text', text, marks }] }
}

function toDom(mark: Mark): DOMOutputSpec {
  const render = mark.type.spec.toDOM
  if (!render) throw new Error('no toDOM')
  return render(mark, true)
}

describe('loadDoc', () => {
  it('loads a valid doc as is', () => {
    const content = JSON.stringify({ type: 'doc', content: [paragraph('hi')] })
    expect(loadDoc(content, schema)).toEqual({ doc: JSON.parse(content), problem: null })
  })

  it('reports an unknown node instead of loading a blank doc', () => {
    const content = JSON.stringify({
      type: 'doc',
      content: [paragraph('kept'), { type: 'mystery', content: [paragraph('lost')] }]
    })
    const loaded = loadDoc(content, schema)
    expect(loaded.problem).toMatch(/mystery/)
    expect(JSON.stringify(loaded.doc)).toContain('kept')
  })

  it('reports an unknown mark', () => {
    const content = JSON.stringify({
      type: 'doc',
      content: [paragraph('x', [{ type: 'sparkle' }])]
    })
    expect(loadDoc(content, schema).problem).toMatch(/sparkle/)
  })

  it('treats plain text as a paragraph', () => {
    expect(loadDoc('just text', schema).problem).toBeNull()
  })

  it('rejects a doc whose top node is not a doc', () => {
    expect(docProblem(schema, { type: 'paragraph' })).not.toBeNull()
  })
})

describe('sanitizeDoc', () => {
  it('drops a link class', () => {
    const doc = sanitizeDoc({
      type: 'doc',
      content: [
        paragraph('x', [{ type: 'link', attrs: { href: 'https://a.b', class: 'fixed inset-0' } }])
      ]
    })
    const node = schema.nodeFromJSON(doc)
    let classes: unknown = 'unset'
    node.descendants((child) => {
      child.marks.forEach((mark) => {
        if (mark.type.name === 'link') classes = mark.attrs.class
      })
    })
    expect(classes).toBeNull()
  })

  it('drops a code block language that is not a plain word', () => {
    const doc = sanitizeDoc({
      type: 'doc',
      content: [
        { type: 'codeBlock', attrs: { language: 'js fixed inset-0' } },
        { type: 'codeBlock', attrs: { language: 'typescript' } }
      ]
    }) as { content: Array<{ attrs: { language: unknown } }> }
    expect(doc.content.map((block) => block.attrs.language)).toEqual([null, 'typescript'])
  })
})

describe('color marks', () => {
  it('render only the palette', () => {
    const color = TEXT_COLORS[1].value
    expect(toDom(schema.marks.textColor.create({ color }))).toEqual([
      'span',
      { style: `color: ${color}` },
      0
    ])
    const crafted = 'red; position: fixed; inset: 0; background: url(https://x)'
    expect(toDom(schema.marks.textColor.create({ color: crafted }))).toEqual(['span', 0])
    expect(toDom(schema.marks.highlightColor.create({ color: crafted }))).toEqual(['span', 0])
    const highlight = HIGHLIGHT_COLORS[2].value
    expect(toDom(schema.marks.highlightColor.create({ color: highlight }))).toEqual([
      'span',
      { style: `background-color: ${highlight}` },
      0
    ])
  })

  it('parse only the palette from pasted HTML', () => {
    const rule = schema.marks.textColor.spec.parseDOM?.[0] as TagParseRule & {
      getAttrs: (value: string) => unknown
    }
    expect(rule.getAttrs('rgb(1, 2, 3)')).toBe(false)
    expect(rule.getAttrs(TEXT_COLORS[2].value)).toEqual({ color: TEXT_COLORS[2].value })
  })
})

describe('cleanPastedSlice', () => {
  it('strips link classes from pasted content', () => {
    const link = schema.marks.link.create({ href: 'https://a.b', class: 'fixed inset-0' })
    const text = schema.text('x', [link])
    const slice = new Slice(schema.nodes.paragraph.create(null, text).content, 0, 0)
    const cleaned = cleanPastedSlice(slice)
    expect(cleaned.content.firstChild?.marks[0].attrs.class).toBeNull()
    expect(cleaned.content.firstChild?.marks[0].attrs.href).toBe('https://a.b')
  })
})

describe('withoutBlockIds', () => {
  it('clears ids on run blocks, nested ones too', () => {
    const copy = withoutBlockIds({
      type: 'blockquote',
      content: [{ type: 'runnableCode', attrs: { blockId: 'b1', language: 'typescript' } }]
    }) as { content: Array<{ attrs: object }> }
    expect(copy.content[0].attrs).toEqual({ blockId: null, language: 'typescript' })
  })
})
