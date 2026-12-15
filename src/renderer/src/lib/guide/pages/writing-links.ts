import {
  GUIDE_PRODUCTS_ID,
  bold,
  bulletList,
  callout,
  code,
  csvEmbed,
  doc,
  example,
  guideLink,
  heading,
  link,
  orderedList,
  paragraph,
  table,
  kbd,
  type DocJson
} from '@/lib/guide/kit'

export function writingLinks(): DocJson {
  return doc(
    paragraph(
      'Notes get more useful when they point at each other and at your data. Paper has three ways to do that: page links, sub-pages, and embeds.'
    ),
    heading(2, 'Page links'),
    paragraph(
      'Type ',
      code('[['),
      ' and a list of pages from every space opens. Keep typing to filter by title, space, or type, then press Enter. The link becomes a chip with the page icon and title, like this one: ',
      guideLink('helpers/dates'),
      '.'
    ),
    bulletList(
      'Click a chip to open the page in this tab.',
      { text: [kbd('⌘'), '-click opens it in a new tab.'] },
      'If the page is deleted, the chip reads Missing page. Click it on your own page to choose another.',
      'Renaming a page updates every chip that points at it.'
    ),
    callout(
      'note',
      paragraph(
        'Page links survive a space export and import, and a duplicated space points its links at its own copies.'
      )
    ),
    heading(2, 'Sub-pages'),
    paragraph(
      code('/sub-page'),
      ' makes a new Markdown page called Untitled in the same folder as the note and leaves a link to it where you typed. The new page does not open, so you can keep writing; click the link when you are ready.'
    ),
    paragraph(
      'To keep a set of notes together, put them in a folder and link them from one index note. That is how this Guide is built: one home page, sections, and pages under them.'
    ),
    heading(2, 'Web links'),
    paragraph(
      'Paste a URL and it becomes a link. Select text and press ',
      kbd('⌘K'),
      ' to add or edit one. A small bar offers Open, Copy, Edit, and Remove. While you edit a page, ',
      kbd('⌘'),
      '-click a link to open it; on a locked page a plain click does. Links open in your browser, for example ',
      link('the TipTap editor', 'https://tiptap.dev'),
      ', which Paper is built on.'
    ),
    heading(2, 'Embeds'),
    table(
      [
        ['Block', 'Shows', 'Notes'],
        [[code('/csv')], 'A CSV page as a grid', 'Edit it in place; Open goes to the page'],
        [[code('/chart')], 'A chart of a CSV page', 'Same controls as the chart view of a table'],
        [[code('/run a page')], 'A Run button for a script page', 'Output appears under it'],
        [
          [code('/run')],
          'A runnable script inside the note',
          'It runs as if it lived next to the note'
        ]
      ],
      { widths: [130, 200, null] }
    ),
    paragraph('The products table, embedded:'),
    csvEmbed(GUIDE_PRODUCTS_ID),
    heading(2, 'Scripts in notes'),
    paragraph(
      'A runnable block in a note runs with the note as its home. It loads pages by title from the same space, and ',
      code('$csv.save'),
      ' writes next to the note. So a note can hold the question, the code, and the answer:'
    ),
    orderedList(
      1,
      'Write what you want to know.',
      'Add a runnable block that loads the table and answers it.',
      'Embed the table or a chart under it.'
    ),
    example(
      'links-answer',
      `// Which product sells the most?
const top = $csv("orders")
  .groupBy("sku")
  .agg({ qty: "sum" })
  .lookup($csv("products"), "sku", "product")
  .top("qty", 1)
top.first()`
    ),
    paragraph(
      'See ',
      guideLink('scripts'),
      ' for more on how scripts find pages, and ',
      bold('Run a page'),
      ' for wiring a longer script into a note.'
    )
  )
}
