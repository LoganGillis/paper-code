import { describe, expect, it } from 'vitest'
import { dragFromSpace, readTreeDrop, writeTreeDrag } from './tree-drag'

function transfer(): {
  types: string[]
  getData: (type: string) => string
  setData: (type: string, value: string) => void
} {
  const data = new Map<string, string>()
  return {
    get types() {
      return [...data.keys()]
    },
    getData: (type) => data.get(type) ?? '',
    setData: (type, value) => void data.set(type, value)
  }
}

describe('sidebar drags', () => {
  it('only lands in the space it came from', () => {
    const data = transfer()
    writeTreeDrag(data, { kind: 'page', id: 'p1', spaceId: 'SpaceA' })
    expect(dragFromSpace(data, 'SpaceA')).toBe(true)
    expect(dragFromSpace(data, 'SpaceB')).toBe(false)
    expect(readTreeDrop(data, 'SpaceA')).toEqual({ kind: 'page', id: 'p1', spaceId: 'SpaceA' })
    expect(readTreeDrop(data, 'SpaceB')).toBeNull()
  })

  it('ignores drops that are not sidebar items', () => {
    const data = transfer()
    data.setData('application/x-paper', '{"kind":"tab","id":"x","spaceId":"S"}')
    expect(readTreeDrop(data, 'S')).toBeNull()
    expect(readTreeDrop(transfer(), 'S')).toBeNull()
  })
})
