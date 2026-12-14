import { describe, expect, it } from 'vitest'
import { getSchema } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { EditorState, TextSelection } from '@tiptap/pm/state'
import type { DecorationSet } from '@tiptap/pm/view'
import { codeHighlightPlugin, codeTokens } from '@/lib/code-highlight'
import { grammarFor, languageLabel } from '@/lib/code-languages'

const schema = getSchema([StarterKit])

const code = (language: string | null, text: string): Record<string, unknown> => ({
  type: 'codeBlock',
  attrs: { language },
  content: [{ type: 'text', text }]
})

function decorations(state: EditorState): string[] {
  const set = state.plugins[0].getState(state) as DecorationSet
  return set
    .find()
    .map(
      (item) =>
        `${item.from}-${item.to}:${(item as unknown as { type: { attrs: { class: string } } }).type.attrs.class}`
    )
    .sort()
}

function fresh(doc: EditorState['doc']): string[] {
  return decorations(EditorState.create({ doc, plugins: [codeHighlightPlugin()] }))
}

describe('code highlighting', () => {
  it('knows the curated languages and their aliases', () => {
    expect(grammarFor('ts')).toBe('typescript')
    expect(grammarFor('HTML')).toBe('xml')
    expect(grammarFor('c++')).toBe('cpp')
    expect(grammarFor('brainfuck')).toBeNull()
    expect(grammarFor(null)).toBeNull()
    expect(languageLabel('py')).toBe('Python')
    expect(languageLabel(null)).toBe('Plain text')
  })

  it('leaves plain text alone', () => {
    const doc = schema.nodeFromJSON({ type: 'doc', content: [code(null, 'const x = 1')] })
    expect(codeTokens(doc.firstChild!)).toEqual([])
  })

  it('keeps decorations equal to a full pass while typing anywhere', () => {
    const doc = schema.nodeFromJSON({
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'intro' }] },
        code('javascript', 'const a = 1 // one'),
        { type: 'paragraph', content: [{ type: 'text', text: 'middle' }] },
        code('python', 'def f():\n    return "x"')
      ]
    })
    let state = EditorState.create({ doc, plugins: [codeHighlightPlugin()] })
    expect(decorations(state).length).toBeGreaterThan(3)
    // Type in the paragraph, then inside each code block, then change a language.
    const edits = [
      (s: EditorState) => s.tr.insertText('!', 3),
      (s: EditorState) => s.tr.insertText(' let b = "s"', 10),
      (s: EditorState) => {
        let pos = -1
        s.doc.forEach((node, offset) => {
          if (node.type.name === 'codeBlock' && node.attrs.language === 'python') pos = offset
        })
        return s.tr.setNodeMarkup(pos, undefined, { language: 'ruby' })
      },
      (s: EditorState) => s.tr.delete(2, 12),
      (s: EditorState) => s.tr.setSelection(TextSelection.create(s.doc, 1))
    ]
    for (const edit of edits) {
      state = state.apply(edit(state))
      expect(decorations(state)).toEqual(fresh(state.doc))
    }
  })
})
