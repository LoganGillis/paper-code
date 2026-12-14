import { Fragment, type Node as PMNode, type Schema } from '@tiptap/pm/model'
import type { EditorView } from '@tiptap/pm/view'
import {
  NodeSelection,
  Selection,
  TextSelection,
  type EditorState,
  type Transaction
} from '@tiptap/pm/state'
import { withoutBlockIds } from '@/lib/markdown-doc'

/** A block the handle can grab: `pos` is just before it, `depth` is its own depth. */
export type BlockTarget = { pos: number; node: PMNode; depth: number }

export type BlockKind =
  | 'paragraph'
  | 'heading1'
  | 'heading2'
  | 'heading3'
  | 'bulletList'
  | 'orderedList'
  | 'taskList'
  | 'blockquote'
  | 'callout'
  | 'toggle'
  | 'codeBlock'

export const BLOCK_KINDS: Array<{ kind: BlockKind; label: string }> = [
  { kind: 'paragraph', label: 'Text' },
  { kind: 'heading1', label: 'Heading 1' },
  { kind: 'heading2', label: 'Heading 2' },
  { kind: 'heading3', label: 'Heading 3' },
  { kind: 'bulletList', label: 'Bulleted list' },
  { kind: 'orderedList', label: 'Numbered list' },
  { kind: 'taskList', label: 'To-do list' },
  { kind: 'blockquote', label: 'Quote' },
  { kind: 'callout', label: 'Callout' },
  { kind: 'toggle', label: 'Toggle' },
  { kind: 'codeBlock', label: 'Code' }
]

const LISTS = new Set(['bulletList', 'orderedList', 'taskList'])
const ITEMS = new Set(['listItem', 'taskItem'])
/** Blocks whose children each get their own handle. */
const CONTAINERS = new Set(['doc', 'column', 'detailsContent'])

function isTarget(node: PMNode, parent: PMNode): boolean {
  if (!node.isBlock) return false
  if (ITEMS.has(node.type.name)) return true
  if (LISTS.has(node.type.name)) return false
  // A callout with one line is one block; with more, each line can move inside it.
  if (parent.type.name === 'callout') return parent.childCount > 1
  return CONTAINERS.has(parent.type.name)
}

/** The innermost block at `pos` that has a handle, or null. */
export function blockAt(doc: PMNode, pos: number): BlockTarget | null {
  if (pos < 0 || pos > doc.content.size) return null
  const $pos = doc.resolve(pos)
  const after = $pos.nodeAfter
  if (after && after.isBlock) {
    if (isTarget(after, $pos.parent)) return { pos, node: after, depth: $pos.depth + 1 }
    if (LISTS.has(after.type.name) && after.firstChild) {
      return { pos: pos + 1, node: after.firstChild, depth: $pos.depth + 2 }
    }
  }
  for (let depth = $pos.depth; depth >= 1; depth -= 1) {
    const node = $pos.node(depth)
    if (isTarget(node, $pos.node(depth - 1))) return { pos: $pos.before(depth), node, depth }
  }
  return null
}

/** The block holding the caret, or the selected block. */
export function caretBlock(state: EditorState): BlockTarget | null {
  const { selection } = state
  if (selection instanceof NodeSelection && selection.node.isBlock) {
    return blockAt(state.doc, selection.from)
  }
  return blockAt(state.doc, selection.from)
}

/** The same block in `doc`, if it is still there. */
export function refreshTarget(doc: PMNode, target: BlockTarget): BlockTarget | null {
  if (target.pos > doc.content.size) return null
  const node = doc.nodeAt(target.pos)
  if (!node || node.type !== target.node.type) return null
  return { pos: target.pos, node, depth: doc.resolve(target.pos).depth + 1 }
}

/** Puts the selection back inside a block that moved from `oldPos` to `newPos`. */
function keepSelection(
  tr: Transaction,
  before: Selection,
  oldPos: number,
  node: PMNode,
  newPos: number
): void {
  const end = oldPos + node.nodeSize
  if (before instanceof NodeSelection && before.from === oldPos) {
    tr.setSelection(NodeSelection.create(tr.doc, newPos))
    return
  }
  if (before.from >= oldPos && before.to <= end) {
    const shift = newPos - oldPos
    tr.setSelection(TextSelection.create(tr.doc, before.from + shift, before.to + shift))
    return
  }
  tr.setSelection(Selection.near(tr.doc.resolve(newPos + 1)))
}

/** Swaps the block with the one above (-1) or below (1) it. Null at the edge. */
export function moveBlock(
  state: EditorState,
  target: BlockTarget,
  dir: -1 | 1
): Transaction | null {
  const $pos = state.doc.resolve(target.pos)
  const parent = $pos.parent
  const index = $pos.index()
  const other = index + dir
  if (other < 0 || other >= parent.childCount) return null
  const sibling = parent.child(other)
  const { node } = target
  const tr = state.tr
  if (dir < 0) {
    const from = target.pos - sibling.nodeSize
    tr.replaceWith(from, target.pos + node.nodeSize, Fragment.from([node, sibling]))
    keepSelection(tr, state.selection, target.pos, node, from)
  } else {
    const from = target.pos
    tr.replaceWith(from, from + node.nodeSize + sibling.nodeSize, Fragment.from([sibling, node]))
    keepSelection(tr, state.selection, target.pos, node, from + sibling.nodeSize)
  }
  return tr.scrollIntoView()
}

/** Removes the block. The last block in a container becomes an empty line; the last list item takes its list along. */
export function deleteBlock(state: EditorState, target: BlockTarget): Transaction {
  const $pos = state.doc.resolve(target.pos)
  const parent = $pos.parent
  if (parent.childCount === 1 && ITEMS.has(target.node.type.name) && $pos.depth >= 1) {
    const listPos = $pos.before($pos.depth)
    return deleteBlock(state, { pos: listPos, node: parent, depth: $pos.depth })
  }
  const tr = state.tr
  const end = target.pos + target.node.nodeSize
  if (parent.childCount === 1) {
    tr.replaceWith(target.pos, end, state.schema.nodes.paragraph.create())
    tr.setSelection(TextSelection.create(tr.doc, target.pos + 1))
  } else {
    tr.delete(target.pos, end)
    const at = Math.min(target.pos, tr.doc.content.size)
    tr.setSelection(Selection.near(tr.doc.resolve(at), $pos.index() === 0 ? 1 : -1))
  }
  return tr.scrollIntoView()
}

/** Inserts a copy of the block below it. Run blocks in the copy get fresh ids later. */
export function duplicateBlock(state: EditorState, target: BlockTarget): Transaction {
  const copy = state.schema.nodeFromJSON(withoutBlockIds(target.node.toJSON()))
  const at = target.pos + target.node.nodeSize
  const tr = state.tr.insert(at, copy)
  tr.setSelection(Selection.near(tr.doc.resolve(at + 1)))
  return tr.scrollIntoView()
}

/** Inserts an empty line below the block, with `text` in it, and puts the caret at its end. */
export function lineBelow(state: EditorState, target: BlockTarget, text = ''): Transaction {
  const { schema } = state
  const { node } = target
  const tr = state.tr
  if (node.type.name === 'paragraph' && node.content.size === 0) {
    if (text) tr.insertText(text, target.pos + 1)
    tr.setSelection(TextSelection.create(tr.doc, target.pos + 1 + text.length))
    return tr.scrollIntoView()
  }
  const at = target.pos + node.nodeSize
  // An item gets a sibling item, so the new line stays in its list.
  const line = ITEMS.has(node.type.name)
    ? node.type.create(
        node.type.name === 'taskItem' ? { checked: false } : null,
        schema.nodes.paragraph.create(null, text ? schema.text(text) : null)
      )
    : schema.nodes.paragraph.create(null, text ? schema.text(text) : null)
  tr.insert(at, line)
  const inner = ITEMS.has(node.type.name) ? at + 2 : at + 1
  tr.setSelection(TextSelection.create(tr.doc, inner + text.length))
  return tr.scrollIntoView()
}

/** The block's colour mark when every bit of its text has the same one, else ''. */
export function blockColor(node: PMNode, mark: 'textColor' | 'highlightColor'): string {
  let color: string | null = null
  let mixed = false
  node.descendants((child) => {
    if (!child.isText) return true
    const found = child.marks.find((item) => item.type.name === mark)
    const value = found ? String(found.attrs.color ?? '') : ''
    if (color === null) color = value
    else if (color !== value) mixed = true
    return false
  })
  return mixed ? '' : (color ?? '')
}

/** Colours (or, with '', clears) all the text in the block. */
export function colorBlock(
  state: EditorState,
  target: BlockTarget,
  mark: 'textColor' | 'highlightColor',
  color: string
): Transaction | null {
  const type = state.schema.marks[mark]
  if (!type || target.node.isAtom) return null
  const from = target.pos + 1
  const to = target.pos + target.node.nodeSize - 1
  const tr = state.tr.removeMark(from, to, type)
  if (color) tr.addMark(from, to, type.create({ color }))
  return tr
}

/** What the block is now, for the Turn into menu; null when it cannot be turned into another. */
export function kindOf(state: EditorState, target: BlockTarget): BlockKind | null {
  const name = target.node.type.name
  if (name === 'paragraph') return 'paragraph'
  if (name === 'heading') return `heading${target.node.attrs.level as 1 | 2 | 3}`
  if (name === 'codeBlock') return 'codeBlock'
  if (name === 'blockquote') return 'blockquote'
  if (name === 'callout') return 'callout'
  if (name === 'details') return 'toggle'
  if (ITEMS.has(name)) {
    const list = state.doc.resolve(target.pos).parent.type.name
    return LISTS.has(list) ? (list as BlockKind) : null
  }
  return null
}

type Parts = { inline: Fragment; rest: PMNode[]; checked: boolean }

function parts(node: PMNode): Parts | null {
  const name = node.type.name
  if (name === 'paragraph' || name === 'heading') {
    return { inline: node.content, rest: [], checked: false }
  }
  if (name === 'codeBlock') {
    const text = node.textContent
    return {
      inline: text ? Fragment.from(node.type.schema.text(text)) : Fragment.empty,
      rest: [],
      checked: false
    }
  }
  if (name === 'details') {
    const summary = node.firstChild
    const body = node.lastChild
    const rest: PMNode[] = []
    body?.forEach((child) => rest.push(child))
    const blank =
      rest.length === 1 && rest[0].type.name === 'paragraph' && rest[0].content.size === 0
    return { inline: summary?.content ?? Fragment.empty, rest: blank ? [] : rest, checked: false }
  }
  if (ITEMS.has(name) || name === 'blockquote' || name === 'callout') {
    const children: PMNode[] = []
    node.forEach((child) => children.push(child))
    const first = children[0]
    const checked = Boolean(node.attrs.checked)
    if (first?.isTextblock && first.type.name !== 'codeBlock') {
      return { inline: first.content, rest: children.slice(1), checked }
    }
    return { inline: Fragment.empty, rest: children, checked }
  }
  return null
}

function textOnly(inline: Fragment): Fragment {
  const kept: PMNode[] = []
  inline.forEach((child) => {
    if (child.isText) kept.push(child)
  })
  return Fragment.from(kept)
}

function build(schema: Schema, kind: BlockKind, { inline, rest, checked }: Parts): PMNode[] {
  const { nodes } = schema
  const paragraph = (): PMNode => nodes.paragraph.create(null, inline)
  switch (kind) {
    case 'paragraph':
      return [paragraph(), ...rest]
    case 'heading1':
    case 'heading2':
    case 'heading3':
      return [nodes.heading.create({ level: Number(kind.slice(-1)) }, inline), ...rest]
    case 'codeBlock': {
      const text = inline.textBetween(0, inline.size, '\n', '\n')
      return [nodes.codeBlock.create(null, text ? schema.text(text) : null), ...rest]
    }
    case 'bulletList':
    case 'orderedList':
      return [nodes[kind].create(null, nodes.listItem.create(null, [paragraph(), ...rest]))]
    case 'taskList':
      return [
        nodes.taskList.create(null, nodes.taskItem.create({ checked }, [paragraph(), ...rest]))
      ]
    case 'blockquote':
      return [nodes.blockquote.create(null, [paragraph(), ...rest])]
    case 'callout':
      return [nodes.callout.create({ kind: 'note' }, [paragraph(), ...rest])]
    case 'toggle':
      return [
        nodes.details.create({ open: true }, [
          nodes.detailsSummary.create(null, textOnly(inline)),
          nodes.detailsContent.create(null, rest.length > 0 ? rest : [nodes.paragraph.create()])
        ])
      ]
  }
}

/** Turns the block into another kind, keeping its text and the blocks inside it. */
export function turnInto(
  state: EditorState,
  target: BlockTarget,
  kind: BlockKind
): Transaction | null {
  const current = kindOf(state, target)
  if (!current || current === kind) return null
  const split = parts(target.node)
  if (!split) return null
  let made: PMNode[]
  try {
    made = build(state.schema, kind, split)
    for (const node of made) node.check()
  } catch {
    return null
  }
  let from = target.pos
  let to = target.pos + target.node.nodeSize
  let lead: PMNode[] = []
  let tail: PMNode[] = []
  if (ITEMS.has(target.node.type.name)) {
    // An item leaves its list: the items before and after it stay as lists of their own.
    const $pos = state.doc.resolve(target.pos)
    const list = $pos.parent
    const index = $pos.index()
    const before: PMNode[] = []
    const after: PMNode[] = []
    list.forEach((child, _offset, at) => {
      if (at < index) before.push(child)
      if (at > index) after.push(child)
    })
    from = $pos.before($pos.depth)
    to = from + list.nodeSize
    if (before.length) lead = [list.copy(Fragment.from(before))]
    if (after.length) tail = [list.copy(Fragment.from(after))]
  }
  const tr = state.tr.replaceWith(from, to, Fragment.from([...lead, ...made, ...tail]))
  const start = from + lead.reduce((sum, node) => sum + node.nodeSize, 0)
  const end = start + made.reduce((sum, node) => sum + node.nodeSize, 0)
  let caret = -1
  tr.doc.nodesBetween(start, Math.min(end, tr.doc.content.size), (node, pos) => {
    if (caret >= 0) return false
    if (node.isTextblock) {
      caret = pos + 1 + node.content.size
      return false
    }
    return true
  })
  if (caret >= 0) tr.setSelection(TextSelection.create(tr.doc, caret))
  return tr.scrollIntoView()
}

/**
 * Starts dragging the block as a move: ProseMirror's own drop then puts it where the drop
 * cursor shows and removes it from where it was.
 */
export function startBlockDrag(
  view: EditorView,
  target: BlockTarget,
  data: DataTransfer | null
): boolean {
  if (!data) return false
  const selection = NodeSelection.create(view.state.doc, target.pos)
  view.dispatch(view.state.tr.setSelection(selection))
  const slice = selection.content()
  const { dom, text } = view.serializeForClipboard(slice)
  data.clearData()
  data.setData('text/html', dom.innerHTML)
  data.setData('text/plain', text)
  data.effectAllowed = 'copyMove'
  const block = view.nodeDOM(target.pos)
  if (block instanceof HTMLElement) data.setDragImage(block, 0, 0)
  view.dragging = { slice, move: true, node: selection } as typeof view.dragging
  return true
}

/** True when text is selected that the selection toolbar applies to (not in code). */
export function hasTextSelection(state: EditorState): boolean {
  const { selection } = state
  if (!(selection instanceof TextSelection) || selection.empty) return false
  if (selection.$from.parent.type.spec.code || selection.$to.parent.type.spec.code) return false
  return state.doc.textBetween(selection.from, selection.to, ' ').trim().length > 0
}
