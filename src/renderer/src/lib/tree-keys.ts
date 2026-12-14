export type TreeCommand =
  | 'up'
  | 'down'
  | 'home'
  | 'end'
  | 'left'
  | 'right'
  | 'open'
  | 'openNewTab'
  | 'openBeside'
  | 'rename'
  | 'trash'
  | 'duplicate'
  | 'copy'
  | 'cut'
  | 'paste'
  | 'moveUp'
  | 'moveDown'
  | 'menu'
  | 'escape'
  | 'undo'
  | 'redo'

export type TreeKey = { command: TreeCommand } | { char: string }

type KeyLike = Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey'>

/**
 * What a key does in the sidebar tree. ⌘ on macOS and Ctrl elsewhere is the command key; Ctrl
 * on macOS is left alone. Plain printable keys come back as `char` for type-ahead.
 */
export function treeKey(event: KeyLike, mac: boolean): TreeKey | null {
  const mod = mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey
  const plain = !event.metaKey && !event.ctrlKey && !event.altKey
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key
  const is = (command: TreeCommand): TreeKey => ({ command })

  if (mod && !event.altKey) {
    if (key === 'z') return is(event.shiftKey ? 'redo' : 'undo')
    if (key === 'y' && !event.shiftKey) return is('redo')
    if (event.shiftKey) return null
    if (key === 'd') return is('duplicate')
    if (key === 'c') return is('copy')
    if (key === 'x') return is('cut')
    if (key === 'v') return is('paste')
    if (key === 'Enter') return is('openNewTab')
    if (key === 'Backspace' && mac) return is('trash')
    return null
  }
  if (event.altKey && !event.metaKey && !event.ctrlKey && !event.shiftKey) {
    if (key === 'ArrowUp') return is('moveUp')
    if (key === 'ArrowDown') return is('moveDown')
    if (key === 'Enter') return is('openBeside')
    return null
  }
  if (event.shiftKey && !event.metaKey && !event.ctrlKey && !event.altKey) {
    if (key === 'F10') return is('menu')
    if (key === 'Enter' && mac) return is('rename')
  }
  if (!plain) return null
  switch (key) {
    case 'ArrowUp':
      return is('up')
    case 'ArrowDown':
      return is('down')
    case 'ArrowLeft':
      return is('left')
    case 'ArrowRight':
      return is('right')
    case 'Home':
      return is('home')
    case 'End':
      return is('end')
    case 'Enter':
      return event.shiftKey ? null : is('open')
    case 'F2':
      return is('rename')
    case 'Delete':
      return is('trash')
    case 'Escape':
      return is('escape')
    case 'ContextMenu':
      return is('menu')
  }
  return event.key.length === 1 ? { char: event.key } : null
}

/** Shortcut text for menus, e.g. `⌘D` on macOS and `Ctrl+D` elsewhere. */
export function shortcutLabel(command: TreeCommand, mac: boolean): string | null {
  const mod = (key: string): string => (mac ? `⌘${key}` : `Ctrl+${key}`)
  switch (command) {
    case 'duplicate':
      return mod('D')
    case 'copy':
      return mod('C')
    case 'cut':
      return mod('X')
    case 'paste':
      return mod('V')
    case 'undo':
      return mod('Z')
    case 'redo':
      return mac ? '⇧⌘Z' : 'Ctrl+Y'
    case 'rename':
      return mac ? '⇧↩' : 'F2'
    case 'trash':
      return mac ? '⌘⌫' : 'Del'
    case 'openNewTab':
      return mac ? '⌘↩' : 'Ctrl+Enter'
    case 'openBeside':
      return mac ? '⌥↩' : 'Alt+Enter'
    default:
      return null
  }
}
