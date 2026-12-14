import { getMarkRange, type Editor } from '@tiptap/core'

export type LinkTarget = {
  from: number
  to: number
  href: string
  top: number
  left: number
  /** Start in the editing state (⌘K, or a new link). */
  editing: boolean
}

/** The link around the caret or selection in `editor`, placed under it, or null. */
export function linkAtSelection(editor: Editor, container: HTMLElement): LinkTarget | null {
  const { state, view } = editor
  const type = state.schema.marks.link
  if (!type) return null
  const { from, to, $from } = state.selection
  const range =
    getMarkRange($from, type) ??
    (from !== to ? getMarkRange(state.doc.resolve(to), type) : undefined)
  if (!range) return null
  const mark =
    $from.marks().find((item) => item.type === type) ??
    state.doc
      .resolve(range.from + 1)
      .marks()
      .find((item) => item.type === type)
  const href = typeof mark?.attrs.href === 'string' ? mark.attrs.href : ''
  return place(view, container, range.from, range.to, href, false)
}

export function place(
  view: Editor['view'],
  container: HTMLElement,
  from: number,
  to: number,
  href: string,
  editing: boolean
): LinkTarget {
  const start = view.coordsAtPos(from)
  const end = view.coordsAtPos(to)
  const box = container.getBoundingClientRect()
  return {
    from,
    to,
    href,
    editing,
    top: Math.max(start.bottom, end.bottom) - box.top + 6,
    left: Math.max(0, start.left - box.left)
  }
}
