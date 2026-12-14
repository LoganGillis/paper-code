import {
  bold,
  bulletList,
  callout,
  code,
  codeBlock,
  doc,
  example,
  guideLink,
  heading,
  paragraph,
  table,
  type DocJson
} from '@/lib/guide/kit'

export function scriptImports(): DocJson {
  return doc(
    paragraph(
      'Scripts load pages by title. There are no file paths: the title you see in the sidebar is the name a script uses.'
    ),
    heading(2, 'Four ways in'),
    table(
      [
        ['Write', 'For', 'You get'],
        [[code('$csv("orders")')], 'CSV pages', 'A $Table'],
        [[code('$json("settings")')], 'JSON pages', 'The parsed value'],
        [
          [code('import orders from "orders"')],
          'Any page',
          'A table, a value, or a script’s exports'
        ],
        [[code('require("orders")')], 'Any page', 'The same, as a function call']
      ],
      { widths: [230, 110, null] }
    ),
    example(
      'imports-four',
      `import orders from "orders"
const products = $csv("products")
console.log(orders.length, "orders,", products.length, "products")
orders.first()`
    ),
    heading(2, 'Names and paths'),
    paragraph('A bare title looks in the same space as the script. Add a path to reach further:'),
    table(
      [
        ['Name', 'Finds'],
        [[code('orders')], 'The page titled orders in this space'],
        [[code('Workshop/orders')], 'orders in the Workshop space'],
        [[code('Workshop/Data/orders')], 'orders in the Data folder of Workshop'],
        [[code('Workshop//orders')], 'orders at the root of Workshop, outside any folder'],
        [
          [code('orders.csv'), ' ', code('orders.json')],
          'The CSV or the JSON page, when both are titled orders'
        ]
      ],
      { widths: [230, null] }
    ),
    bulletList(
      'When a bare title matches several pages, the one in the script’s own folder wins.',
      'Otherwise the run stops with an error that lists every full path, so you can pick one.',
      'A title with a slash in it, such as Q1/Q2 sales, still works when the path finds nothing.',
      'Archived and trashed pages are never loaded.'
    ),
    callout(
      'note',
      paragraph(
        'The Guide is a small exception: its examples prefer the Guide’s own sample tables, ',
        code('orders'),
        ' and ',
        code('products'),
        ', over pages of yours with the same titles. Your scripts never see the samples.'
      )
    ),
    heading(2, 'Sharing code between scripts'),
    paragraph(
      'A script page can export functions and values, and other scripts import them by title. Make a page called ',
      code('utils'),
      ':'
    ),
    codeBlock(
      'javascript',
      `export const revenue = (row) => row.qty * row.unit_price

export function priced(orders, products) {
  return orders.lookup(products, "sku", "unit_price").assign({ revenue })
}`
    ),
    paragraph('Then, from another script in the same space:'),
    codeBlock(
      'javascript',
      `import { priced } from "utils"

priced($csv("orders"), $csv("products")).sum("revenue")`
    ),
    bulletList(
      'Each page is loaded once per run, so two imports of utils share one copy.',
      'If two scripts import each other, the second one sees the first half-loaded. Move the shared part to a third page.',
      { text: ['The editor lists a script’s exports after ', code('import { '), '.'] }
    ),
    heading(2, 'Reading fresh data'),
    paragraph(
      'A run reads each page as it is stored when the run starts. A page saved earlier in the same run by ',
      code('$csv.save'),
      ' or ',
      code('$json.save'),
      ' reads back as saved. See ',
      guideLink('helpers/saving'),
      '.'
    ),
    paragraph(
      bold('Copy as'),
      ' in a page menu has an import line, $csv line, or $json line ready to paste.'
    )
  )
}
