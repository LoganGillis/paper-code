import { describe, expect, it } from 'vitest'
import { treeKey } from './tree-keys'

type Key = Parameters<typeof treeKey>[0]

const key = (
  name: string,
  mods: Partial<Record<'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey', boolean>> = {}
): Key => ({ key: name, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...mods })

describe('treeKey', () => {
  it('maps undo and redo for each platform', () => {
    expect(treeKey(key('z', { metaKey: true }), true)).toEqual({ command: 'undo' })
    expect(treeKey(key('Z', { metaKey: true, shiftKey: true }), true)).toEqual({ command: 'redo' })
    expect(treeKey(key('z', { ctrlKey: true }), false)).toEqual({ command: 'undo' })
    expect(treeKey(key('y', { ctrlKey: true }), false)).toEqual({ command: 'redo' })
    expect(treeKey(key('Z', { ctrlKey: true, shiftKey: true }), false)).toEqual({ command: 'redo' })
    // Ctrl on macOS is not the command key.
    expect(treeKey(key('z', { ctrlKey: true }), true)).toBeNull()
    expect(treeKey(key('z', { metaKey: true }), false)).toBeNull()
  })

  it('maps the clipboard, duplicate, and trash', () => {
    expect(treeKey(key('c', { metaKey: true }), true)).toEqual({ command: 'copy' })
    expect(treeKey(key('x', { metaKey: true }), true)).toEqual({ command: 'cut' })
    expect(treeKey(key('v', { metaKey: true }), true)).toEqual({ command: 'paste' })
    expect(treeKey(key('d', { ctrlKey: true }), false)).toEqual({ command: 'duplicate' })
    expect(treeKey(key('Delete'), false)).toEqual({ command: 'trash' })
    expect(treeKey(key('Backspace', { metaKey: true }), true)).toEqual({ command: 'trash' })
    expect(treeKey(key('Backspace'), true)).toBeNull()
  })

  it('opens with Enter and its modifiers, renames with F2 or ⇧↩ on macOS', () => {
    expect(treeKey(key('Enter'), true)).toEqual({ command: 'open' })
    expect(treeKey(key('Enter', { metaKey: true }), true)).toEqual({ command: 'openNewTab' })
    expect(treeKey(key('Enter', { altKey: true }), false)).toEqual({ command: 'openBeside' })
    expect(treeKey(key('F2'), false)).toEqual({ command: 'rename' })
    expect(treeKey(key('Enter', { shiftKey: true }), true)).toEqual({ command: 'rename' })
    expect(treeKey(key('Enter', { shiftKey: true }), false)).toBeNull()
  })

  it('moves rows with ⌥↑/⌥↓ and opens the menu from the keyboard', () => {
    expect(treeKey(key('ArrowUp', { altKey: true }), true)).toEqual({ command: 'moveUp' })
    expect(treeKey(key('ArrowDown', { altKey: true }), false)).toEqual({ command: 'moveDown' })
    expect(treeKey(key('ArrowDown'), false)).toEqual({ command: 'down' })
    expect(treeKey(key('F10', { shiftKey: true }), false)).toEqual({ command: 'menu' })
    expect(treeKey(key('ContextMenu'), false)).toEqual({ command: 'menu' })
  })

  it('passes printable keys on for type-ahead', () => {
    expect(treeKey(key('o'), true)).toEqual({ char: 'o' })
    expect(treeKey(key('O', { shiftKey: true }), true)).toEqual({ char: 'O' })
    expect(treeKey(key('o', { altKey: true }), true)).toBeNull()
    expect(treeKey(key('Tab'), true)).toBeNull()
  })
})
