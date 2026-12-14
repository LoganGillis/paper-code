import {
  GUIDE_ORDERS_ID,
  blockMath,
  bold,
  bulletList,
  callout,
  chartEmbed,
  code,
  codeBlock,
  columns,
  csvEmbed,
  divider,
  doc,
  example,
  guideLink,
  heading,
  inlineDate,
  inlineMath,
  italic,
  orderedList,
  paragraph,
  quote,
  table,
  tableOfContents,
  taskList,
  todo,
  toggle,
  kbd,
  type DocJson
} from '@/lib/guide/kit'

export function writingBlocks(): DocJson {
  return doc(
    paragraph(
      'Every block below is live: this page is made of them. Type ',
      code('/'),
      ' and the block name on any Markdown page to add one.'
    ),
    tableOfContents(),

    heading(2, 'Text and headings'),
    paragraph(
      'Plain text is the default block. Three heading sizes give a page its shape, and they feed the table of contents. Type ',
      code('# '),
      ', ',
      code('## '),
      ', or ',
      code('### '),
      ' at the start of a line, or use ',
      code('/h1'),
      ' to ',
      code('/h3'),
      '.'
    ),

    heading(2, 'Lists'),
    columns(
      [
        paragraph(bold('Bulleted'), ' — ', code('- ')),
        bulletList({ text: ['Spaces'], children: [bulletList('Folders', 'Pages')] }, 'Tabs')
      ],
      [
        paragraph(bold('Numbered'), ' — ', code('1. ')),
        orderedList(1, 'Open a table', 'Filter it', 'Chart it')
      ],
      [
        paragraph(bold('To-do'), ' — ', code('[] ')),
        taskList(todo('Write it down', true), todo('Check it off'))
      ]
    ),
    paragraph(
      'Press Tab to indent a list item and ',
      kbd('⇧Tab'),
      ' to bring it back. Click a checkbox to tick it.'
    ),

    heading(2, 'Toggles'),
    paragraph(
      'A toggle hides its body until you open it. ',
      code('/toggle'),
      ' turns the current line into the summary. Toggle headings (',
      code('/toggle h1'),
      ' to ',
      code('/toggle h3'),
      ') fold a whole section.'
    ),
    toggle('Open me', [
      paragraph('A toggle can hold any block: lists, code, tables, even other toggles.'),
      toggle('One more', [paragraph('That is all there is.')])
    ]),
    toggle('A toggle heading', [paragraph('It reads like a heading and folds like a toggle.')], {
      level: 3
    }),

    heading(2, 'Quotes and callouts'),
    quote(paragraph('A quote sets text apart. Start a line with ', code('> '), '.')),
    paragraph(
      'A callout draws attention. There are four kinds; click the icon of a callout to change its kind. Backspace at its start unwraps it, and Enter on an empty last line leaves it.'
    ),
    callout('note', paragraph(bold('Note. '), 'Context the reader should have.')),
    callout('tip', paragraph(bold('Tip. '), 'A better way to do something.')),
    callout('warning', paragraph(bold('Warning. '), 'Something that can surprise you.')),
    callout('danger', paragraph(bold('Danger. '), 'Something that can lose work.')),

    heading(2, 'Code'),
    paragraph(
      'A code block keeps text as typed, with highlighting for 27 languages. Pick the language from its corner, and copy it with the button that appears on hover. Type ',
      code('```'),
      ' to start one, or ',
      code('```ts'),
      ' to set the language too.'
    ),
    codeBlock(
      'typescript',
      `type Order = { sku: string; qty: number }

export function total(orders: Order[]): number {
  return orders.reduce((sum, order) => sum + order.qty, 0)
}`
    ),
    paragraph(
      'A ',
      bold('runnable script'),
      ' is code that runs. Press its Run button or ',
      kbd('⌘↵'),
      '. The output appears under it.'
    ),
    example('blocks-run', `console.log("Hello from the Guide.")\n$today.format("dddd D MMMM")`),
    paragraph(
      'The maximize button opens the block as a page of its own, with the full output panel. Edits there write back into the note.'
    ),

    heading(2, 'Equations'),
    paragraph(
      'Inline math sits in a sentence: the mean is ',
      inlineMath('\\bar{x} = \\frac{1}{n}\\sum_{i=1}^{n} x_i'),
      '. Type ',
      code('$$x^2$$'),
      ' for inline math, ',
      code('$$$x^2$$$'),
      ' for a block, or use ',
      code('/math'),
      '. Click a formula to edit it.'
    ),
    blockMath('\\text{revenue} = \\sum_{\\text{orders}} \\text{qty} \\times \\text{unit\\_price}'),

    heading(2, 'Dates'),
    paragraph(
      code('/date'),
      ' adds a date chip such as ',
      inlineDate('2026-03-02'),
      '. Click it to pick another day.'
    ),

    heading(2, 'Tables'),
    paragraph(
      code('/table'),
      ' adds a 3 by 3 table with a header row. Inside a table a small toolbar inserts, moves, and deletes rows and columns and turns the header row or column on and off. Tab moves to the next cell, and Tab in the last cell adds a row. Drag a column edge to resize it.'
    ),
    table(
      [
        ['Shortcut', 'Where', 'Does'],
        ['Tab', 'Last cell', 'Adds a row'],
        ['Enter', 'Any cell', 'Starts a new line in the cell'],
        ['Paste', 'Anywhere', 'A spreadsheet range becomes a table']
      ],
      { widths: [130, 130, null] }
    ),
    callout(
      'tip',
      paragraph(
        'For real data, use a CSV page instead. It sorts, filters, charts, and scripts can read it. See ',
        guideLink('tables'),
        '.'
      )
    ),

    heading(2, 'Images'),
    paragraph(
      'Paste or drop an image, or use ',
      code('/image'),
      ' and choose a file. PNG, JPEG, WebP, GIF, and BMP work, up to 25 MB. Paper shrinks large images and keeps them inside the page, so nothing is fetched from the web. Drag the side handles to resize, pick an alignment, and add alt text and a caption.'
    ),

    heading(2, 'Columns'),
    paragraph(
      code('/2 columns'),
      ', ',
      code('/3 columns'),
      ', or ',
      code('/4 columns'),
      ' lay blocks side by side. Backspace in an empty column removes it.'
    ),
    columns(
      [paragraph(bold('Plan')), paragraph('What should happen.')],
      [paragraph(bold('Do')), paragraph('What did happen.')],
      [paragraph(bold('Check')), paragraph('What to change next time.')]
    ),

    heading(2, 'Table of contents'),
    paragraph(
      code('/toc'),
      ' lists the headings of the page and keeps up as you edit. Click an entry to jump there. The one at the top of this page is an example.'
    ),

    heading(2, 'Paper blocks'),
    paragraph(
      'These blocks connect a note to the rest of your pages. ',
      guideLink('writing/links'),
      ' covers them in full.'
    ),
    bulletList(
      {
        text: [
          bold('CSV preview'),
          ' shows a table page inside the note. You can edit it in place.'
        ]
      },
      { text: [bold('Chart'), ' draws a chart of a table page.'] },
      {
        text: [
          bold('Run a page'),
          ' puts a Run button for a script page in the note, with its output.'
        ]
      },
      { text: [bold('Page link'), ' and ', bold('Sub-page'), ' link to other pages.'] }
    ),
    paragraph('A CSV preview of the Guide orders table:'),
    csvEmbed(GUIDE_ORDERS_ID),
    paragraph('And a chart of the same table:'),
    chartEmbed(GUIDE_ORDERS_ID, { kind: 'bar', x: 'region', y: 'qty' }),
    divider(),
    paragraph(
      italic('A divider, like the one above, is '),
      code('---'),
      italic(' or '),
      code('/divider'),
      italic('.')
    )
  )
}
