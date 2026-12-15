import {
  bold,
  callout,
  code,
  doc,
  guideLink,
  heading,
  paragraph,
  table,
  kbd,
  type DocJson
} from '@/lib/guide/kit'

export function writingPage(): DocJson {
  return doc(
    paragraph(
      'A Markdown page is a note you write in place, the way you would in Notion. There is no preview mode: headings, lists, and blocks take shape as you type, and the page saves itself.'
    ),
    heading(2, 'Two keys to remember'),
    table(
      [
        ['Type', 'To'],
        [[code('/')], 'Open the block menu. Keep typing to filter it, then press Enter.'],
        [[code('[[')], 'Link another page. Pick it from the list that opens.']
      ],
      { widths: [120, null] }
    ),
    paragraph(
      'The slash menu opens at the start of a line or after a space. It groups blocks into ',
      bold('Basic'),
      ', ',
      bold('Lists'),
      ', ',
      bold('Media'),
      ', ',
      bold('Layout'),
      ', and ',
      bold('Paper'),
      '. Every item has a few aliases, so ',
      code('/todo'),
      ', ',
      code('/task'),
      ' and ',
      code('/[]'),
      ' all find the to-do list.'
    ),
    heading(2, 'What a note can hold'),
    table(
      [
        ['Group', 'Blocks'],
        ['Basic', 'Text, headings 1–3, quote, callout, code block, divider, equations, date'],
        ['Lists', 'Bulleted, numbered, to-do, toggle list, toggle headings'],
        ['Media', 'Image, table'],
        ['Layout', '2, 3, or 4 columns, table of contents'],
        ['Paper', 'Runnable script, run a page, CSV preview, chart, page link, sub-page']
      ],
      { widths: [120, null] }
    ),
    callout(
      'note',
      paragraph(
        'Everything on this page, and every page in this Guide, is built from those blocks. The Guide is just Markdown pages you cannot edit.'
      )
    ),
    heading(2, 'Saving and history'),
    paragraph(
      'Pages save as you type. ',
      bold('Version history'),
      ' in the page menu keeps snapshots of earlier text, and saves less than 20 seconds apart share one. ',
      kbd('⌘S'),
      ' takes a snapshot right away.'
    ),
    paragraph(
      'Read on: ',
      guideLink('writing/blocks'),
      ' covers every block, ',
      guideLink('writing/links'),
      ' covers linking and embedding, and ',
      guideLink('writing/formatting'),
      ' covers text styles and shortcuts.'
    )
  )
}
