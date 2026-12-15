import { describe, expect, it } from 'vitest'
import type { SpaceTree } from '@shared/api'
import { markdownToDoc } from '@shared/markdown-transfer'
import { byteSize, contentFacts, countOf, groupDigits, pageLocation } from './page-info'

const facts = (type: Parameters<typeof contentFacts>[0], content: string): string[] =>
  contentFacts(type, content).map((fact) => `${fact.label}: ${fact.value}`)

describe('numbers', () => {
  it('groups digits and picks the singular', () => {
    expect(groupDigits(999)).toBe('999')
    expect(groupDigits(1204)).toBe('1,204')
    expect(groupDigits(12345678)).toBe('12,345,678')
    expect(countOf(1, 'row')).toBe('1 row')
    expect(countOf(0, 'row')).toBe('0 rows')
    expect(countOf(1200, 'key')).toBe('1,200 keys')
  })

  it('writes sizes the way people read them', () => {
    expect(byteSize(1)).toBe('1 byte')
    expect(byteSize(812)).toBe('812 bytes')
    expect(byteSize(1229)).toBe('1.2 KB')
    expect(byteSize(48 * 1024)).toBe('48 KB')
    expect(byteSize(3.4 * 1024 * 1024)).toBe('3.4 MB')
  })
})

describe('contentFacts', () => {
  it('counts the words and characters of a note, not its markup', () => {
    const doc = markdownToDoc('# Plan\n\nShip the **first** draft.\n\n- one\n- two\n')
    expect(facts('markdown', doc)).toEqual(['Words: 7', 'Characters: 31'])
    expect(facts('markdown', markdownToDoc(''))).toEqual(['Words: 0', 'Characters: 0'])
  })

  it('measures a table in rows and columns, without the header', () => {
    expect(facts('csv', 'a,b,c\n1,2,3\n4,5,6\n')).toEqual([
      'Table: 2 rows × 3 columns',
      'Size: 18 bytes'
    ])
    expect(facts('csv', 'only\n')).toEqual(['Table: 0 rows × 1 column', 'Size: 5 bytes'])
    expect(facts('csv', '')).toEqual(['Table: 0 rows × 0 columns', 'Size: 0 bytes'])
  })

  it('says what JSON holds', () => {
    expect(facts('json', '{\n  "a": 1,\n  "b": 2\n}\n')).toEqual([
      'Holds: Object with 2 keys',
      'Lines: 4',
      'Size: 23 bytes'
    ])
    expect(facts('json', '[1,2,3]')[0]).toBe('Holds: List of 3 items')
    expect(facts('json', '"hi"')[0]).toBe('Holds: A string')
    expect(facts('json', 'null')[0]).toBe('Holds: null')
    expect(facts('json', '{"a":')[0]).toBe('Holds: Not valid JSON')
    expect(facts('json', '  ')[0]).toBe('Holds: Empty')
  })

  it('counts the lines and characters of a script, and bytes as stored', () => {
    expect(facts('javascript', 'const a = 1\nconsole.log(a)\n')).toEqual([
      'Lines: 2',
      'Characters: 27',
      'Size: 27 bytes'
    ])
    expect(facts('typescript', 'const s = "é"')).toEqual([
      'Lines: 1',
      'Characters: 13',
      'Size: 14 bytes'
    ])
    expect(facts('javascript', '')).toEqual(['Lines: 0', 'Characters: 0', 'Size: 0 bytes'])
  })
})

describe('pageLocation', () => {
  const trees: Record<string, SpaceTree> = {
    S1: {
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
      folders: [
        {
          id: 'data',
          name: 'Data',
          parentId: null,
          sortOrder: 0,
          icon: 'Folder',
          iconColor: 'slate',
          pages: [],
          folders: [
            {
              id: 'q1',
              name: 'Q1',
              parentId: 'data',
              sortOrder: 0,
              icon: 'Folder',
              iconColor: 'slate',
              pages: [],
              folders: []
            }
          ]
        }
      ],
      archivedPages: [],
      trashedPages: []
    }
  }

  it('names the space, then each folder down', () => {
    expect(pageLocation({ spaceId: 'S1', folderId: 'q1' }, trees)).toEqual([
      'Workshop',
      'Data',
      'Q1'
    ])
    expect(pageLocation({ spaceId: 'S1', folderId: null }, trees)).toEqual(['Workshop'])
  })

  it('stops at the space for a folder that is gone, and at nothing for a missing space', () => {
    expect(pageLocation({ spaceId: 'S1', folderId: 'gone' }, trees)).toEqual(['Workshop'])
    expect(pageLocation({ spaceId: 'S9', folderId: null }, trees)).toEqual([])
  })
})
