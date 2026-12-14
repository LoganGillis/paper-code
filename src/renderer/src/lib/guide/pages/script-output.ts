import {
  bold,
  bulletList,
  callout,
  code,
  doc,
  example,
  guideLink,
  heading,
  paragraph,
  table,
  tableOfContents,
  kbd,
  type DocJson
} from '@/lib/guide/kit'

export function scriptOutput(): DocJson {
  return doc(
    paragraph(
      'Everything a script prints lands in the output panel under the editor. Runnable blocks in notes show a smaller version right under the block.'
    ),
    tableOfContents(),
    heading(2, 'What shows up'),
    table(
      [
        ['You write', 'The output shows'],
        [[code('console.log("text")')], 'A line of text'],
        [[code('console.log(table)')], 'A grid, when a $Table is the only thing logged'],
        [[code('console.log(object)')], 'A tree you can fold'],
        [[code('console.warn'), ', ', code('console.error')], 'Lines marked as warnings or errors'],
        ['A last expression', 'The result, under the logs, as a grid, tree, or text'],
        ['An error', 'The message in red; nothing after it runs']
      ],
      { widths: [240, null] }
    ),
    example(
      'output-kinds',
      `const orders = $csv("orders")
console.log("Shapes:", orders.shape)
console.log(orders.head(3))
console.log({ regions: orders.distinct("region"), first: orders.first() })
console.warn("Two orders are still pending")
orders.countBy("status")`
    ),
    paragraph(
      'Dates print as readable text, and ',
      code('$secrets'),
      ' prints only names. Secret values are masked wherever they appear.'
    ),
    heading(2, 'The panel'),
    bulletList(
      { text: [bold('Filter'), ' by level: All, Logs, Warnings, or Errors.'] },
      {
        text: [
          bold('Wrap lines'),
          ' for long text, and ',
          bold('Stick to the bottom'),
          ' to follow a long run.'
        ]
      },
      { text: [bold('Copy output'), ' copies it all as text.'] },
      {
        text: [
          bold('Save as page'),
          ' keeps a result: a table as a CSV page, an object as a JSON page, or the whole output as a Markdown page.'
        ]
      },
      { text: [bold('Clear output'), ' empties it.'] }
    ),
    heading(2, 'Docking'),
    paragraph(
      'The ',
      bold('Output position'),
      ' menu on the panel puts it at the ',
      bold('Bottom'),
      ', on the ',
      bold('Left'),
      ' or ',
      bold('Right'),
      ' of the editor, or in a ',
      bold('Separate window'),
      '. The choice sticks. In a pane too narrow for a side dock, the output stays at the bottom.'
    ),
    bulletList(
      'Drag the divider to resize the panel. Double-click it to reset.',
      { text: [kbd('⌘J'), ' hides or shows the panel.'] },
      'In a separate window, Dock output brings it back. That window only shows output; it cannot change your pages.'
    ),
    heading(2, 'Run history'),
    paragraph(
      bold('Run history'),
      ' in the page menu of a script lists past runs, newest first. Pick one to see its source and output. Each script keeps its newest 50 runs.'
    ),
    bulletList(
      'A run is kept only when the script page ran its own saved text. Runnable blocks in notes are not kept.',
      'Secret values are masked before a run is stored.'
    ),
    callout(
      'tip',
      paragraph(
        'When a run fails, read the first red line: it names the page, column, or line that went wrong. Typos in page and column names are usually flagged in the editor before you run. More in ',
        guideLink('scripts'),
        '.'
      )
    )
  )
}
