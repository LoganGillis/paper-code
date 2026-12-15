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
  type DocJson
} from '@/lib/guide/kit'

export function helperSaving(): DocJson {
  return doc(
    paragraph(
      code('$csv.save(name, data)'),
      ' and ',
      code('$json.save(name, value)'),
      ' write a page next to the running script: same space, same folder. In a note, that means next to the note. One line converts a table either way.'
    ),
    tableOfContents(),
    heading(2, 'Try it'),
    paragraph(
      'The Guide never saves pages. Run this and the output says what it would have saved instead, then reads the copies back, because saves are visible to later reads in the same run.'
    ),
    example(
      'convert',
      `$json.save("orders", $csv("orders"))       // CSV → JSON page
$csv.save("orders copy", $json("orders"))  // JSON → CSV page
$json("orders").length`
    ),
    paragraph(
      'In your own script the same lines make two pages, and the output shows a chip for each one that opens it.'
    ),
    heading(2, 'What each one takes'),
    table(
      [
        ['Call', 'Takes'],
        [
          [code('$csv.save')],
          'A $Table, a list of objects, a list of lists, an object holding a list, or CSV text'
        ],
        [[code('$json.save')], 'Any JSON value. A table is written as its rows']
      ],
      { widths: [140, null] }
    ),
    paragraph('Both return what a later read of the page would give, so you can keep chaining.'),
    example(
      'summary',
      `const summary = $csv("orders")
  .lookup($csv("products"), "sku", "unit_price")
  .assign({ revenue: (row) => row.qty * row.unit_price })
  .groupBy("region")
  .agg({ qty: "sum", revenue: "sum" })
$csv.save("revenue by region", summary)`
    ),
    heading(2, 'Names'),
    bulletList(
      {
        text: [
          'A bare title: ',
          code('"summary"'),
          ' or ',
          code('"summary.csv"'),
          '. No slashes, at most 120 characters.'
        ]
      },
      'A live page here with the same title and type is replaced. Its old text is kept in Version history.',
      'A locked page is never replaced, and a title two pages share is refused. The output says which.',
      'Otherwise a new page is made.'
    ),
    heading(2, 'When pages are written'),
    paragraph(
      'Pages are written ',
      bold('after'),
      ' the run, all together, and only if it finished without an error or a timeout. A run that fails saves nothing and lists what it did not save. If a run saves the same title twice, the last one wins.'
    ),
    callout(
      'note',
      paragraph(
        'Limits: 20 pages a run, 2,000,000 characters a page, and 8,000,000 in all. Secret values are masked in saved pages, as in logs.'
      )
    ),
    paragraph(
      'Without code, ',
      bold('Convert to'),
      ' in a page menu makes the same kind of copy. See ',
      guideLink('tools'),
      '.'
    )
  )
}
