import {
  GUIDE_ORDERS_ID,
  bold,
  bulletList,
  callout,
  code,
  columns,
  csvEmbed,
  doc,
  guideLink,
  heading,
  paragraph,
  table,
  tableOfContents,
  toggle,
  kbd,
  type DocJson
} from '@/lib/guide/kit'

export function tablesPage(): DocJson {
  return doc(
    paragraph(
      'A CSV page is a table you edit in a grid, like a small spreadsheet. The file underneath stays plain CSV, so it imports, exports, and loads into scripts as it is.'
    ),
    tableOfContents(),
    paragraph(
      'Try it on the Guide orders table below. It is locked, so you can select, find, filter, and copy, but not change it. Make a CSV page of your own to edit.'
    ),
    csvEmbed(GUIDE_ORDERS_ID),
    heading(2, 'Editing'),
    bulletList(
      'Click a cell to select it. Type to replace it, or press Enter, F2, or double-click to edit it.',
      'Enter saves and moves down. Tab moves right. Esc cancels.',
      'Drag the small square at the corner of a selection down or right to fill.',
      {
        text: [
          kbd('⌘C'),
          ', ',
          kbd('⌘X'),
          ', and ',
          kbd('⌘V'),
          ' copy, cut, and paste ranges, also to and from other spreadsheets.'
        ]
      },
      {
        text: [
          'Backspace or Delete clears the selection. ',
          kbd('⌘Z'),
          ' undoes, ',
          kbd('⌘⇧Z'),
          ' or ',
          kbd('⌘Y'),
          ' redoes.'
        ]
      }
    ),
    paragraph(
      'The status line under the grid shows where you are. Select a range of numbers and it shows their count, sum, average, minimum, and maximum.'
    ),
    heading(2, 'Menus'),
    paragraph('Right-click a header, a row number, or a cell for what fits there.'),
    columns(
      [
        paragraph(bold('Column')),
        bulletList(
          'Sort A → Z, Z → A, Filter…',
          'Rename, insert, duplicate',
          'Move left or right',
          'Fill down, trim spaces',
          'Change case',
          'Split by a delimiter',
          'Fit width, copy, clear, delete'
        )
      ],
      [
        paragraph(bold('Row')),
        bulletList('Insert above or below', 'Duplicate', 'Move up or down', 'Copy, clear, delete'),
        paragraph(bold('Cell')),
        bulletList('Cut, copy, paste, clear', 'Sort by this column', 'Filter by this value')
      ]
    ),
    paragraph(
      'Double-click the edge of a column header to fit the column to its contents. ',
      kbd('⌥↓'),
      ' opens the column menu from the keyboard, and ',
      kbd('⇧F10'),
      ' opens the menu for the selection.'
    ),
    heading(2, 'Find and replace'),
    paragraph(
      kbd('⌘F'),
      ' opens Find in table, with Replace with next to it. Step through matches, match case, replace one, or replace all.'
    ),
    heading(2, 'Filter'),
    paragraph(
      bold('Filter'),
      ' in the bar (',
      kbd('⌘⇧L'),
      ') adds a filter box under each header. The status line says how many rows match; click it to clear every filter.'
    ),
    table(
      [
        ['Type', 'Keeps rows where the cell'],
        [[code('east')], 'contains "east", in any case'],
        [[code('=paid')], 'is exactly "paid"'],
        [[code('!=paid')], 'is anything but "paid"'],
        [[code('>2'), ' ', code('>=2'), ' ', code('<2'), ' ', code('<=2')], 'compares as a number'],
        [[code('=')], 'is empty'],
        [[code('!=')], 'is not empty']
      ],
      { widths: [200, null] }
    ),
    heading(2, 'Tools'),
    paragraph('The Tools menu in the bar cleans up a whole table at once:'),
    bulletList(
      'Remove duplicate rows',
      'Remove empty rows and columns',
      'Trim spaces in every cell',
      'Use first row as header, or use header as first row',
      'Add row numbers',
      'Transpose'
    ),
    paragraph('Each one can be undone with Undo last change, or ', kbd('⌘Z'), '.'),
    heading(2, 'Grid keys'),
    toggle('Every key in the grid', [
      table(
        [
          ['Keys', 'Does'],
          ['Arrows', ['Move; with ', kbd('⇧'), ', extend the selection']],
          [[kbd('⌘'), ' + arrow'], 'Jump to the edge of the data'],
          ['Home, End', ['Start or end of the row; with ', kbd('⌘'), ', the corners']],
          ['Page Up, Page Down', 'Move a screen at a time'],
          [[kbd('⇧Space')], 'Select the row'],
          [[code('Ctrl+Space')], 'Select the column'],
          [[kbd('⌘A')], 'Select all'],
          ['Enter, F2', ['Edit the cell; ', kbd('⇧↵'), ' moves up']],
          [[code('Tab'), ' ', kbd('⇧Tab')], 'Move right or left'],
          [[kbd('⌥⇧'), ' + arrow'], 'Move the row or column'],
          [[kbd('⇧F10')], 'Open the menu']
        ],
        { widths: [200, null] }
      )
    ]),
    callout(
      'tip',
      paragraph(
        'Switch the bar from Table to Chart to plot the same data. See ',
        guideLink('tables/charts'),
        '. To reshape a table with code, see ',
        guideLink('helpers/tables'),
        '.'
      )
    )
  )
}
