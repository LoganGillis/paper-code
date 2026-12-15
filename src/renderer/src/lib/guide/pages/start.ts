import {
  bold,
  bulletList,
  callout,
  code,
  doc,
  guideLink,
  heading,
  orderedList,
  paragraph,
  table,
  tableOfContents,
  taskList,
  todo,
  toggle,
  kbd,
  type DocJson
} from '@/lib/guide/kit'

export function startPage(): DocJson {
  return doc(
    paragraph(
      'Paper is laid out like a desk. The sidebar on the left holds your spaces and pages. The strip at the top holds tabs. The page you are reading sits in the middle.'
    ),
    tableOfContents(),
    heading(2, 'Spaces, folders, and pages'),
    paragraph(
      'A ',
      bold('space'),
      ' is a workspace with its own icon, color, and secrets. Folders nest inside a space, and pages live in a folder or at the space root.'
    ),
    table(
      [
        ['Page type', 'Holds', 'Read it from a script'],
        ['Markdown', 'Notes, with rich blocks', '—'],
        ['CSV', 'A table, edited in a grid', [code('$csv("title")')]],
        ['JSON', 'Data, as text, a tree, or a table', [code('$json("title")')]],
        ['JavaScript, TypeScript', 'Scripts you run', [code('import x from "title"')]]
      ],
      { widths: [180, null, 220] }
    ),
    paragraph(
      'Use the ',
      code('+'),
      ' next to Search to make a space. Hover a space and use its ',
      code('+'),
      ', or right-click a space or folder and choose New, to add a page of any type, a folder, or to import files. Drag pages and folders to reorder them within a space.'
    ),
    callout(
      'note',
      paragraph(
        'Titles matter. Scripts find pages by title, so two pages called ',
        code('orders'),
        ' in one space need a path to tell them apart. See ',
        guideLink('scripts/imports'),
        '.'
      )
    ),
    heading(2, 'Tabs'),
    bulletList(
      'Opening a page replaces the current tab, so tabs do not pile up.',
      {
        text: [
          kbd('⌘'),
          '-click, middle-click, or ',
          bold('Open in new tab'),
          ' adds a tab instead.'
        ]
      },
      'Right-click a tab and choose Pin tab to keep it: a pinned tab is never replaced and is skipped by Close other tabs.',
      {
        text: [kbd('⌘1'), ' to ', kbd('⌘8'), ' switch tabs, ', kbd('⌘9'), ' goes to the last one.']
      },
      { text: [kbd('⌘W'), ' closes a tab, never the window. Middle-click a tab to close it too.'] }
    ),
    heading(2, 'Split view'),
    paragraph(
      'Right-click a page or a tab and choose ',
      bold('Open beside'),
      ' to show it in a second pane on the right of the current one. Both pages share one tab. Drag the divider to resize, and use the ',
      code('×'),
      ' in the corner, or ',
      kbd('⌘W'),
      ', to close the side pane.'
    ),
    heading(2, 'The desk'),
    paragraph(
      'The house icon at the left of the tab strip is the desk. It is always there and cannot be closed; ',
      kbd('⌘0'),
      ' jumps to it. It shows the date and this week, a list of recently changed pages, and a line to write on.'
    ),
    paragraph(
      'Type on the line and press Enter. Paper makes a Markdown page in the current space, titled with what you wrote. It is the fastest way to catch a thought.'
    ),
    heading(2, 'Archive and trash'),
    bulletList(
      'Archive a page to hide it from the tree without deleting it. The archive button at the bottom of the sidebar shows archived pages.',
      'Move to trash removes a page. The trash button lists what is there; restore a page from its menu.',
      'Pages in the trash are deleted for good after 30 days. Locked pages are kept.'
    ),
    heading(2, 'A first five minutes'),
    taskList(
      todo('Open a CSV page and change a cell.'),
      todo('Make a Markdown page and type / to see every block.'),
      todo(['Run the examples in ', guideLink('helpers/tables'), '.']),
      todo('Make a script page and load a table with $csv.'),
      todo('Open two pages side by side.')
    ),
    toggle('Where is my data?', [
      paragraph(
        'In one database file on this computer. There is no account and no sync. ',
        guideLink('data'),
        ' explains backups, exports, and how secrets are sealed.'
      )
    ]),
    toggle('What does the Guide not change?', [
      orderedList(
        1,
        'It never edits your pages.',
        'Its examples never save pages. When one would, the output says what it would have saved.',
        'Its sample tables are separate from your own, so deleting yours does not break it.'
      )
    ])
  )
}
