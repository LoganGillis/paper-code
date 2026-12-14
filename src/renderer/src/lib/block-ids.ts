import type { Node as PMNode } from '@tiptap/pm/model'
import { Plugin, PluginKey, type EditorState, type Transaction } from '@tiptap/pm/state'
import { Mapping, type Mappable } from '@tiptap/pm/transform'
import { newBlockId } from '@/lib/run-block'

const RUN_BLOCK = 'runnableCode'

function blockIdPositions(doc: PMNode): Map<string, number[]> {
  const ids = new Map<string, number[]>()
  doc.descendants((node, pos) => {
    if (node.type.name === RUN_BLOCK) {
      const id = typeof node.attrs.blockId === 'string' ? node.attrs.blockId : ''
      if (id) ids.set(id, [...(ids.get(id) ?? []), pos])
      return false
    }
    return !node.isTextblock
  })
  return ids
}

/**
 * Positions of run blocks whose `blockId` another block in `doc` also has. The block that held the
 * id before the change keeps it (found by mapping its old position); otherwise the first one does.
 */
export function duplicateBlockIds(
  doc: PMNode,
  before?: { doc: PMNode; mapping: Mappable }
): number[] {
  const repeats: number[] = []
  let previous: Map<string, number[]> | null = null
  for (const [id, positions] of blockIdPositions(doc)) {
    if (positions.length < 2) continue
    let keep = positions[0]
    if (before) {
      previous ??= blockIdPositions(before.doc)
      const old = previous.get(id)?.[0]
      const mapped = old === undefined ? -1 : before.mapping.map(old, 1)
      if (positions.includes(mapped)) keep = mapped
    }
    for (const pos of positions) if (pos !== keep) repeats.push(pos)
  }
  return repeats
}

/** A transaction giving every repeated run block a fresh id, or null when ids are unique. */
export function fixDuplicateBlockIds(
  state: EditorState,
  before?: { doc: PMNode; mapping: Mappable },
  makeId: () => string = newBlockId
): Transaction | null {
  const repeats = duplicateBlockIds(state.doc, before)
  if (repeats.length === 0) return null
  const tr = state.tr
  for (const pos of repeats) tr.setNodeAttribute(pos, 'blockId', makeId())
  return tr
}

/** Keeps run block ids unique when blocks are duplicated, pasted, or dropped. */
export function uniqueBlockIdsPlugin(makeId: () => string = newBlockId): Plugin {
  return new Plugin({
    key: new PluginKey('paperUniqueBlockIds'),
    appendTransaction(transactions, oldState, newState) {
      if (!transactions.some((tr) => tr.docChanged)) return null
      const mapping = new Mapping()
      for (const tr of transactions) mapping.appendMapping(tr.mapping)
      return fixDuplicateBlockIds(newState, { doc: oldState.doc, mapping }, makeId)
    }
  })
}
