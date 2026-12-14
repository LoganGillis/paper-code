/** One key in a shortcut. "mod" is ⌘ on a Mac and Ctrl elsewhere. */
export type ShortcutKey = 'mod' | 'shift' | 'alt' | string

export type Shortcut = { keys: ShortcutKey[]; label: string; or?: ShortcutKey[] }

export type ShortcutGroup = { title: string; items: Shortcut[] }

/** Every keyboard shortcut Paper has, for the shortcuts sheet. */
export const SHORTCUTS: ShortcutGroup[] = [
  {
    title: 'Anywhere',
    items: [
      { keys: ['mod', 'K'], label: 'Search pages and run commands' },
      { keys: ['mod', 'shift', 'P'], label: 'Commands only' },
      { keys: ['mod', 'S'], label: 'Save a snapshot of the page' },
      { keys: ['mod', 'F'], label: 'Find in the page' }
    ]
  },
  {
    title: 'Tabs',
    items: [
      { keys: ['mod', 'W'], label: 'Close the tab' },
      { keys: ['mod', 'shift', 'W'], label: 'Close the window' },
      { keys: ['mod', '0'], label: 'Go to the desk' },
      { keys: ['mod', '1'], or: ['mod', '8'], label: 'Go to a tab' },
      { keys: ['mod', '9'], label: 'Go to the last tab' },
      { keys: ['mod', 'Click'], label: 'Open a page in a new tab' }
    ]
  },
  {
    title: 'Pages',
    items: [
      { keys: ['mod', 'Enter'], label: 'Run the script' },
      { keys: ['mod', 'H'], label: 'Find and replace in a script' },
      { keys: ['mod', 'D'], label: 'Duplicate the Markdown block' },
      { keys: ['/'], label: 'Insert a block in Markdown' }
    ]
  },
  {
    title: 'Search',
    items: [
      { keys: ['>'], label: 'Type first to list commands only' },
      { keys: ['mod', 'Enter'], label: 'Open the page in a new tab' }
    ]
  }
]

/** How a key reads on this platform. */
export function keyLabel(key: ShortcutKey, mac: boolean): string {
  if (key === 'mod') return mac ? '⌘' : 'Ctrl'
  if (key === 'shift') return mac ? '⇧' : 'Shift'
  if (key === 'alt') return mac ? '⌥' : 'Alt'
  if (key === 'Enter') return mac ? '↩' : 'Enter'
  return key
}
