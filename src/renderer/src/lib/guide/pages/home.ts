import {
  bold,
  bulletList,
  callout,
  columns,
  doc,
  guideLink,
  heading,
  paragraph,
  kbd,
  type DocJson
} from '@/lib/guide/kit'

export function homePage(): DocJson {
  return doc(
    paragraph(
      'Paper is a notebook that lives on your computer. It keeps notes, tables, JSON, and scripts side by side, and the scripts can read the rest. Nothing is sent anywhere.'
    ),
    paragraph(
      'This Guide is a set of read-only pages. Toggles open, code copies, and every runnable example runs against two small sample tables that ship with the Guide, so it keeps working even after you delete the sample data.'
    ),
    callout(
      'tip',
      paragraph(
        bold('New here? '),
        'Read ',
        guideLink('start'),
        ' first. It takes five minutes and covers everything the rest of the Guide builds on.'
      )
    ),
    heading(2, 'Find your way around'),
    columns(
      [
        paragraph(bold('Move between pages')),
        bulletList(
          'The cards below open each section.',
          'Breadcrumbs at the top lead back up.',
          'Previous and Next sit at the foot of every page.',
          'The contents button at the top left lists every page.'
        )
      ],
      [
        paragraph(bold('Open pages your way')),
        bulletList(
          'A click opens a page in this tab.',
          { text: [kbd('⌘'), '-click or middle-click opens a new tab.'] },
          'Right-click a link for Open beside.',
          { text: ['Search with ', kbd('⌘K'), ' and type a topic.'] }
        )
      ]
    ),
    heading(2, 'In one paragraph'),
    paragraph(
      'Pages live in ',
      bold('spaces'),
      ' and ',
      bold('folders'),
      '. A page is Markdown (a note), CSV (a table), JSON (data), or a JavaScript or TypeScript script. Scripts load other pages by their title, shape the data with the ',
      guideLink('helpers'),
      ', and can save the result as a new page. Notes can hold runnable code, live tables, and charts, so a page can explain its own numbers.'
    )
  )
}
