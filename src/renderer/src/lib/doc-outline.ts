import type { Node as PMNode } from '@tiptap/pm/model'
import { toggleLevel } from '@shared/markdown-attrs'

export type DocHeading = { pos: number; level: number; text: string }

/** Headings and toggle headings in document order, for a table of contents. */
export function docHeadings(doc: PMNode): DocHeading[] {
  const out: DocHeading[] = []
  doc.descendants((node, pos) => {
    if (node.type.name === 'heading') {
      out.push({ pos, level: Number(node.attrs.level) || 1, text: node.textContent.trim() })
      return false
    }
    if (node.type.name === 'details') {
      const level = toggleLevel(node.attrs.level)
      const summary = node.firstChild
      if (level && summary) out.push({ pos: pos + 1, level, text: summary.textContent.trim() })
    }
    return !node.isTextblock && !node.isAtom
  })
  return out
}
