import {
  bold,
  callout,
  code,
  doc,
  guideLink,
  heading,
  kbd,
  paragraph,
  table,
  tableOfContents,
  type DocJson
} from '@/lib/guide/kit'
import type { BlockNode, Inline } from '@/lib/doc-build'
import { isMac } from '@/lib/platform'

type Row = [Inline[], string]

const keys = (rows: Row[]): BlockNode => table([['Keys', 'Does'], ...rows], { widths: [220, null] })

const k = (...shortcuts: string[]): Inline[] =>
  shortcuts.flatMap((item, i) => (i ? [' ', kbd(item)] : [kbd(item)]))

export function keyboardPage(): DocJson {
  return doc(
    paragraph(
      'Every shortcut in Paper, by where it works. Keys act only where your focus is: the grid keys work in a focused grid, the sidebar keys in the sidebar, and so on. ',
      bold('Keyboard shortcuts'),
      ' in Settings or the palette shows the main ones at a glance.'
    ),
    tableOfContents(),
    heading(2, 'Anywhere'),
    keys([
      [k('⌘K'), 'Search pages and commands'],
      [k('⌘⇧P'), 'Commands only'],
      [k('⌘S'), 'Take a snapshot of the page'],
      [k('⌘F'), 'Find in the page'],
      [k('⌘0'), 'Go to the desk'],
      [[kbd('⌘1'), ' to ', kbd('⌘8')], 'Go to a tab'],
      [k('⌘9'), 'Go to the last tab'],
      [k('⌘W'), 'Close the side pane, then the tab'],
      [k('⌘⇧W'), 'Close the window'],
      [[kbd('⌘'), ' + click'], 'Open a page in a new tab']
    ]),
    heading(2, 'Sidebar'),
    paragraph('Click a row, or tab into the sidebar, then:'),
    keys([
      [[code('↑'), ' ', code('↓'), ' ', code('Home'), ' ', code('End')], 'Move between rows'],
      [[code('←'), ' ', code('→')], 'Close or open a folder'],
      [[code('Enter')], 'Open the page'],
      [k('⌘↵'), 'Open it in a new tab'],
      [k('⌥↵'), 'Open it beside'],
      [[code('F2')], 'Rename'],
      [[code('Delete'), ...(isMac() ? [' ', kbd('⌘⌫')] : [])], 'Move to trash'],
      [k('⌘D'), 'Duplicate'],
      [k('⌘C', '⌘X', '⌘V'), 'Copy, cut, and paste pages and folders'],
      [k('⌥↑', '⌥↓'), 'Move the row up or down'],
      [k('⌘Z'), 'Undo the last change'],
      [k('⌘⇧Z', '⌘Y'), 'Redo'],
      [[kbd('⇧F10')], 'Open the menu for the row'],
      [['A letter'], 'Jump to the next row that starts with it']
    ]),
    paragraph(
      'Undo in the sidebar remembers the last 100 changes: renames, new pages, moves, pastes, duplicates, icons, locks, archiving, trash and restore, and conversions.'
    ),
    heading(2, 'Markdown'),
    keys([
      [[code('/')], 'Block menu'],
      [[code('[[')], 'Link a page'],
      [k('⌘B', '⌘I', '⌘U'), 'Bold, italic, underline'],
      [k('⌘⇧S', '⌘E'), 'Strikethrough, inline code'],
      [k('⌘K'), 'Add or edit a link on the selection'],
      [k('⌘⌥1', '⌘⌥2', '⌘⌥3'), 'Headings'],
      [k('⌘⇧8', '⌘⇧7', '⌘⇧9'), 'Bulleted, numbered, and to-do lists'],
      [k('⌘D'), 'Duplicate the block'],
      [[code('Tab'), ' ', kbd('⇧Tab')], 'Indent, outdent, or move between table cells'],
      [k('⌘↵'), 'Run the runnable block you are typing in'],
      [k('⌘Z', '⌘⇧Z'), 'Undo and redo']
    ]),
    paragraph('More in ', guideLink('writing/formatting'), '.'),
    heading(2, 'Scripts'),
    keys([
      [k('⌘↵'), 'Run'],
      [k('⌘F'), 'Find'],
      [k('⌘H'), 'Find and replace'],
      [k('⌘J'), 'Hide or show the output'],
      [[code('Ctrl+Space')], 'Show completions']
    ]),
    heading(2, 'Tables'),
    keys([
      [['Arrows, ', kbd('⇧'), ' + arrows'], 'Move, or extend the selection'],
      [[kbd('⌘'), ' + arrows'], 'Jump to the edge'],
      [[code('Enter'), ' ', code('F2')], 'Edit the cell'],
      [[code('Esc')], 'Cancel the edit'],
      [k('⌘C', '⌘X', '⌘V'), 'Copy, cut, paste'],
      [[code('Delete')], 'Clear'],
      [k('⌘A'), 'Select all'],
      [k('⇧Space'), 'Select the row'],
      [k('⌘⇧L'), 'Show the filters'],
      [k('⌥↓'), 'Column menu'],
      [k('⌥⇧↑', '⌥⇧↓'), 'Move rows'],
      [k('⌥⇧←', '⌥⇧→'), 'Move columns'],
      [k('⌘Z', '⌘⇧Z'), 'Undo and redo']
    ]),
    heading(2, 'JSON'),
    keys([
      [k('⌥⇧F'), 'Format'],
      [k('⌥⇧M'), 'Minify'],
      [k('⌥⇧S'), 'Sort keys'],
      [[code('/')], 'Filter the tree'],
      [k('⌘⇧C'), 'Copy the path, in the tree']
    ]),
    heading(2, 'Palette'),
    keys([
      [[code('>')], 'Commands only, typed first'],
      [[code('↑'), ' ', code('↓')], 'Move'],
      [[code('Enter')], 'Open or run'],
      [k('⌘↵'), 'Open the page in a new tab']
    ]),
    callout(
      'note',
      paragraph(
        'Keys on this page are shown for this computer. On Windows and Linux, Paper uses Ctrl where a Mac uses ',
        code('⌘'),
        ', and Alt for ',
        code('⌥'),
        '.'
      )
    )
  )
}
