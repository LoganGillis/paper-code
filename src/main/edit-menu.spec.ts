import { describe, expect, it } from 'vitest'
import type { MenuItemConstructorOptions } from 'electron'
import { editMenu } from './edit-menu'

function items(
  isMac: boolean,
  run: (command: string) => void = () => undefined
): MenuItemConstructorOptions[] {
  return editMenu(isMac, run).submenu as MenuItemConstructorOptions[]
}

describe('editMenu', () => {
  it('routes Undo and Redo and keeps the clipboard roles', () => {
    const ran: string[] = []
    const mac = items(true, (command) => ran.push(command))
    const undo = mac.find((item) => item.label === 'Undo')
    const redo = mac.find((item) => item.label === 'Redo')
    expect(undo?.accelerator).toBe('CmdOrCtrl+Z')
    expect(redo?.accelerator).toBe('Shift+CmdOrCtrl+Z')
    undo?.click?.({} as never, undefined, {} as never)
    redo?.click?.({} as never, undefined, {} as never)
    expect(ran).toEqual(['undo', 'redo'])
    expect(mac.map((item) => item.role).filter(Boolean)).toEqual([
      'cut',
      'copy',
      'paste',
      'pasteAndMatchStyle',
      'delete',
      'selectAll'
    ])
  })

  it('uses Ctrl+Y for Redo off macOS', () => {
    expect(items(false).find((item) => item.label === 'Redo')?.accelerator).toBe('CmdOrCtrl+Y')
  })
})
