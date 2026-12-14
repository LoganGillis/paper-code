const PAYLOAD_TYPE = 'application/x-paper'
const SPACE_TYPE = 'application/x-paper-space-'

export type TreeDrag = { kind: 'page' | 'folder'; id: string; spaceId: string }

type DragData = Pick<DataTransfer, 'getData' | 'setData'> & { types: readonly string[] }

/** Starts a sidebar drag. The space also goes in a type so targets can refuse it on drag-over. */
export function writeTreeDrag(data: DragData, drag: TreeDrag): void {
  data.setData(PAYLOAD_TYPE, JSON.stringify(drag))
  data.setData(`${SPACE_TYPE}${drag.spaceId.toLowerCase()}`, '')
}

/** True while dragging a sidebar item from `spaceId` (types are all that is readable then). */
export function dragFromSpace(data: Pick<DragData, 'types'>, spaceId: string): boolean {
  return data.types.includes(`${SPACE_TYPE}${spaceId.toLowerCase()}`)
}

/** The dropped item, or null unless it is a page or folder from `spaceId`. */
export function readTreeDrop(data: Pick<DragData, 'getData'>, spaceId: string): TreeDrag | null {
  try {
    const value = JSON.parse(data.getData(PAYLOAD_TYPE)) as Partial<TreeDrag> | null
    if (!value || (value.kind !== 'page' && value.kind !== 'folder')) return null
    if (typeof value.id !== 'string' || value.spaceId !== spaceId) return null
    return { kind: value.kind, id: value.id, spaceId }
  } catch {
    return null
  }
}
