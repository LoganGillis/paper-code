import { describe, expect, it } from 'vitest'
import type { FolderNode, SpaceTree } from '@shared/api'
import {
  ALREADY_HERE,
  INSIDE_ITSELF,
  filterMoveTargets,
  firstMoveTarget,
  moveTargets
} from './move-targets'

function folder(id: string, folders: FolderNode[] = []): FolderNode {
  return {
    id,
    name: id,
    parentId: null,
    sortOrder: 0,
    icon: 'Folder',
    iconColor: 'sage',
    pages: [],
    folders
  }
}

const tree: SpaceTree = {
  space: {
    id: 'S1',
    name: 'Workshop',
    icon: 'BookOpen',
    iconColor: 'slate',
    secretsExposed: false,
    createdAt: '',
    updatedAt: ''
  },
  pages: [],
  folders: [folder('Data', [folder('Q1', [folder('Raw')]), folder('Q2')]), folder('Scripts')],
  archivedPages: [],
  trashedPages: []
}

const row = (target: { name: string; depth: number; disabled?: string }): string =>
  `${'  '.repeat(target.depth)}${target.name}${target.disabled ? ` (${target.disabled})` : ''}`

describe('moveTargets', () => {
  it('lists the space, then every folder in tree order', () => {
    expect(moveTargets(tree, { kind: 'page', id: 'p', folderId: 'Q1' }).map(row)).toEqual([
      'Workshop',
      '  Data',
      `    Q1 (${ALREADY_HERE})`,
      '      Raw',
      '    Q2',
      '  Scripts'
    ])
  })

  it('marks the top of the space for a page that is already there', () => {
    const targets = moveTargets(tree, { kind: 'page', id: 'p', folderId: null })
    expect(targets[0]).toMatchObject({ folderId: null, disabled: ALREADY_HERE })
    expect(firstMoveTarget(targets)).toBe(1)
  })

  it('never offers a folder itself or anything inside it', () => {
    expect(moveTargets(tree, { kind: 'folder', id: 'Data', parentId: null }).map(row)).toEqual([
      `Workshop (${ALREADY_HERE})`,
      `  Data (${INSIDE_ITSELF})`,
      `    Q1 (${INSIDE_ITSELF})`,
      `      Raw (${INSIDE_ITSELF})`,
      `    Q2 (${INSIDE_ITSELF})`,
      '  Scripts'
    ])
    expect(moveTargets(tree, { kind: 'folder', id: 'Q1', parentId: 'Data' }).map(row)).toEqual([
      'Workshop',
      `  Data (${ALREADY_HERE})`,
      `    Q1 (${INSIDE_ITSELF})`,
      `      Raw (${INSIDE_ITSELF})`,
      '    Q2',
      '  Scripts'
    ])
  })

  it('keeps the parents of each folder for its path', () => {
    const raw = moveTargets(tree, { kind: 'page', id: 'p', folderId: null }).find(
      (target) => target.folderId === 'Raw'
    )
    expect(raw?.parents).toEqual(['Data', 'Q1'])
  })
})

describe('filterMoveTargets', () => {
  const targets = moveTargets(tree, { kind: 'page', id: 'p', folderId: 'Q1' })

  it('returns everything for an empty search', () => {
    expect(filterMoveTargets(targets, '  ')).toBe(targets)
  })

  it('matches every word in the path and one in the name, flattened', () => {
    expect(filterMoveTargets(targets, 'q').map(row)).toEqual([`Q1 (${ALREADY_HERE})`, 'Q2'])
    expect(filterMoveTargets(targets, 'data raw').map(row)).toEqual(['Raw'])
    expect(filterMoveTargets(targets, 'WORK').map(row)).toEqual(['Workshop'])
    expect(filterMoveTargets(targets, 'nope')).toEqual([])
  })

  it('says there is nothing to pick when every match is disabled', () => {
    expect(filterMoveTargets(targets, 'q1').map(row)).toEqual([`Q1 (${ALREADY_HERE})`])
    expect(firstMoveTarget(filterMoveTargets(targets, 'q1'))).toBe(-1)
  })
})
