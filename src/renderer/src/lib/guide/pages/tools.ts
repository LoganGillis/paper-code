import {
  bold,
  bulletList,
  callout,
  code,
  doc,
  guideLink,
  heading,
  kbd,
  paragraph,
  table,
  tableOfContents,
  toggle,
  type DocJson
} from '@/lib/guide/kit'

export function toolsPage(): DocJson {
  return doc(
    paragraph(
      'Every page has the same set of tools. Find them in the ',
      code('•••'),
      ' menu at the top right of a page, by right-clicking a page in the sidebar or a tab, or by typing in the command palette.'
    ),
    tableOfContents(),
    heading(2, 'The page menu'),
    table(
      [
        ['Tool', 'Does'],
        ['Open in new tab, Open beside', 'Open the page without leaving this one'],
        ['Duplicate', 'Makes a copy next to it'],
        ['Convert to', 'Makes a copy as another type'],
        ['Copy as', 'Puts the page on the clipboard in a format of your choice'],
        ['Export as', 'Saves the page as a file'],
        ['Move to…', 'Moves it to another folder in the same space'],
        ['Page info', 'Words, characters, rows, lines, size, and where it lives'],
        ['Version history', 'Earlier snapshots; restore one to bring it back'],
        ['Run history', 'Past runs of a script, with their output'],
        ['Lock page', 'Stops edits, moves, archiving, and deleting until you unlock it'],
        ['Spellcheck', 'Turns spelling marks on or off for this page'],
        ['Archive, Move to trash', 'Hide it, or delete it after 30 days']
      ],
      { widths: [230, null] }
    ),
    heading(2, 'Convert'),
    paragraph(
      'Convert to makes a ',
      bold('copy'),
      ' and leaves the page alone. The copy is called “title copy”, so scripts that load the original by title keep working.'
    ),
    table(
      [
        ['From', 'To'],
        ['CSV', 'JSON (a list of records), Markdown (a table)'],
        ['JSON', 'CSV (when it holds records), Markdown'],
        ['JavaScript', 'TypeScript'],
        ['TypeScript', 'JavaScript']
      ],
      { widths: [160, null] }
    ),
    paragraph(
      'Scripts can do the same with ',
      code('$csv.save'),
      ' and ',
      code('$json.save'),
      '; see ',
      guideLink('helpers/saving'),
      '.'
    ),
    heading(2, 'Copy and export'),
    table(
      [
        ['Page', 'Copy as and Export as'],
        ['Markdown', 'Markdown, plain text'],
        ['CSV', 'CSV, TSV, JSON, Markdown table'],
        ['JSON', 'JSON, minified JSON, CSV'],
        ['Script', 'JavaScript or TypeScript']
      ],
      { widths: [160, null] }
    ),
    paragraph(
      'Copy as also has ',
      bold('Path'),
      ', and for tables, JSON, and scripts an ',
      bold('import line'),
      ' ready to paste into a script.'
    ),
    heading(2, 'Import'),
    paragraph(
      'Drag files onto the sidebar, or choose ',
      bold('Import files…'),
      ' from a space or folder menu or the palette. Each file becomes a page of the matching type.'
    ),
    bulletList(
      'Tables: .csv and .tsv',
      'Data: .json',
      'Notes: .md, .markdown, and .txt',
      'Scripts: .js, .mjs, .cjs, and .ts',
      'Up to 25 MB a file.'
    ),
    paragraph(
      bold('New page from clipboard'),
      ' makes a page from what you copied and picks its type from the text.'
    ),
    heading(2, 'Move and organise'),
    bulletList(
      'Drag pages and folders in the sidebar to reorder them or move them into a folder.',
      'Move to… does the same from a menu. Pages stay in their space.',
      {
        text: [
          'In the sidebar, ',
          kbd('⌘C'),
          ', ',
          kbd('⌘X'),
          ', and ',
          kbd('⌘V'),
          ' copy, cut, and paste pages and folders.'
        ]
      },
      {
        text: [
          'Most sidebar changes can be undone with ',
          kbd('⌘Z'),
          '; see ',
          guideLink('keyboard'),
          '.'
        ]
      }
    ),
    heading(2, 'The command palette'),
    paragraph(
      kbd('⌘K'),
      ' searches pages by title and runs commands. Type ',
      code('>'),
      ' first, or press ',
      kbd('⌘⇧P'),
      ', to list commands only.'
    ),
    table(
      [
        ['Group', 'Has'],
        ['This page', 'Every tool from the page menu'],
        ['New', 'New pages of each type, from the clipboard, or from files'],
        ['Go to', 'The desk, the Guide, and each space'],
        ['Tabs', 'Close this tab, the others, or all of them'],
        ['View', 'Show the archive or trash, and the theme'],
        ['Help', 'Keyboard shortcuts, Settings, and every Guide page']
      ],
      { widths: [140, null] }
    ),
    paragraph(
      'Enter opens a page in this tab and ',
      kbd('⌘↵'),
      ' in a new one. With nothing typed, the palette lists the pages you opened last.'
    ),
    heading(2, 'Spaces'),
    toggle('Export, import, and duplicate a space', [
      bulletList(
        'Export space writes a folder with a file per page and a paper.json that keeps titles, order, and links.',
        'Import space reads such a folder back as a new space.',
        'Duplicate makes a copy whose page links point at its own pages.',
        'Delete space… removes it after asking.'
      )
    ]),
    callout(
      'note',
      paragraph(
        'A Guide page’s own menu has only Copy as. Its sample tables can also be converted or exported, which gives you an editable copy of them.'
      )
    )
  )
}
