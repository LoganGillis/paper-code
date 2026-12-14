import {
  GUIDE_ORDERS_ID,
  GUIDE_PRODUCTS_ID,
  bulletList,
  callout,
  code,
  csvEmbed,
  doc,
  example,
  guideLink,
  heading,
  paragraph,
  table,
  tableOfContents,
  toggle,
  type DocJson
} from '@/lib/guide/kit'

const ref = (...names: string[]): Array<ReturnType<typeof code> | string> =>
  names.flatMap((name, i) => (i ? [' ', code(name)] : [code(name)]))

export function helperTables(): DocJson {
  return doc(
    paragraph(
      code('$csv("title")'),
      ' loads a CSV page as a ',
      code('$Table'),
      ': rows of objects with methods for filtering, grouping, joining, and reshaping. Methods never change the table; each returns a new one, so you can chain them.'
    ),
    tableOfContents(),
    heading(2, 'The sample tables'),
    paragraph(
      'Every example on this page uses these two tables. Numbers and true / false are read as values; everything else stays text.'
    ),
    csvEmbed(GUIDE_ORDERS_ID),
    csvEmbed(GUIDE_PRODUCTS_ID),

    heading(2, 'Look at a table'),
    example(
      'look',
      `const orders = $csv("orders")
console.log(orders.columns)
console.log(orders.shape, "rows and columns")
console.log(orders[0].customer, "is the first customer")
orders.describe()`
    ),
    paragraph(
      code('head'),
      ' and ',
      code('tail'),
      ' take the first or last rows, ',
      code('first'),
      ' and ',
      code('last'),
      ' a single row, and ',
      code('describe'),
      ' summarises every number column.'
    ),

    heading(2, 'Filter and sort'),
    paragraph(
      code('where'),
      ' keeps rows that match a column and value, an object of them, or a function. ',
      code('sort'),
      ' orders by a column, numbers and dates by value and text the way people expect, with empty cells last.'
    ),
    example(
      'filter',
      `const orders = $csv("orders")
console.log(orders.where("region", "East").length, "orders in the East")
console.log(orders.where({ status: "paid", sku: "SKU-TEA" }).pluck("qty"))
const [paid, rest] = orders.partition("status", "paid")
console.log(paid.length, "paid,", rest.length, "not yet")
orders.where((row) => row.qty >= 3).sort("qty", "desc")`
    ),
    example('top', `$csv("orders").top("qty", 3)`),

    heading(2, 'Columns'),
    paragraph(
      code('select'),
      ' keeps columns, ',
      code('drop'),
      ' removes them, ',
      code('rename'),
      ' renames them, and ',
      code('assign'),
      ' adds or replaces one from each row. ',
      code('cast'),
      ' converts a column to numbers, dates, or text.'
    ),
    example(
      'columns',
      `$csv("orders")
  .cast({ date: "date" })
  .assign({ month: (row) => row.date.format("MMM"), big: (row) => row.qty > 2 })
  .rename({ qty: "quantity" })
  .select("order_id", "month", "quantity", "big")
  .head(5)`
    ),

    heading(2, 'Count and add up'),
    example(
      'numbers',
      `const orders = $csv("orders")
console.log("total", orders.sum("qty"), "mean", $fmt.round(orders.mean("qty"), 2))
console.log("median", orders.median("qty"), "max", orders.max("qty"))
orders.countBy("status")`
    ),

    heading(2, 'Group'),
    paragraph(
      code('groupBy'),
      ' splits rows by a column. ',
      code('agg'),
      ' sums, averages, counts, or lists each group, and ',
      code('having'),
      ' keeps the rows of the groups that pass a test.'
    ),
    example('group', `$csv("orders").groupBy("region").agg({ qty: "sum" }).sort("qty", "desc")`),
    example('group-list', `$csv("orders").groupBy("customer").agg({ qty: "sum", sku: "list" })`),
    example(
      'having',
      `// Orders from customers who ordered more than twice
$csv("orders")
  .groupBy("customer")
  .having((rows) => rows.count() > 2)
  .select("customer", "order_id", "sku", "qty")`
    ),
    paragraph(
      'Aggregates: ',
      ...ref(
        'sum',
        'mean',
        'min',
        'max',
        'count',
        'first',
        'last',
        'median',
        'std',
        'variance',
        'mode',
        'distinct',
        'list'
      ),
      '.'
    ),

    heading(2, 'Join'),
    paragraph(
      code('lookup'),
      ' copies columns from another table by a shared key. ',
      code('leftJoin'),
      ', ',
      code('innerJoin'),
      ', ',
      code('rightJoin'),
      ', and ',
      code('fullJoin'),
      ' combine whole rows.'
    ),
    example(
      'lookup',
      `$csv("orders")
  .lookup($csv("products"), "sku", "product", "unit_price")
  .assign({ revenue: (row) => row.qty * row.unit_price })
  .select("order_id", "product", "qty", "revenue")
  .top("revenue", 5)`
    ),
    paragraph(
      'Which products have never been ordered? A full join leaves their order columns empty:'
    ),
    example(
      'unsold',
      `$csv("orders").fullJoin($csv("products"), "sku").where("order_id", null).select("sku", "product")`
    ),

    heading(2, 'Reshape'),
    paragraph(
      code('pivot'),
      ' spreads a column into new columns, ',
      code('melt'),
      ' folds columns back into rows, and ',
      code('bins'),
      ' counts numbers in ranges.'
    ),
    example('pivot', `$csv("orders").pivot("region", "status", "qty")`),
    example('melt', `$csv("orders").melt(["order_id", "region"]).head(4)`),
    example('bins', `$csv("orders").bins("qty", 2)`),

    heading(2, 'Rank and running totals'),
    example(
      'rank',
      `$csv("orders").rank("qty").select("order_id", "qty", "rank").sort("rank").head(5)`
    ),
    example(
      'cumsum',
      `$csv("orders").sort("date").cumsum("qty").select("date", "qty", "qty_total")`
    ),

    heading(2, 'Get it out'),
    paragraph(
      code('toCsv'),
      ', ',
      code('toJson'),
      ', ',
      code('toMarkdown'),
      ', and ',
      code('toObjects'),
      ' turn a table into text or plain data. To keep it as a page, see ',
      guideLink('helpers/saving'),
      '.'
    ),
    example('markdown', `$csv("orders").countBy("region").toMarkdown()`),

    heading(2, 'Every method'),
    toggle('Open the full list', [
      table(
        [
          ['Family', 'Methods'],
          ['Shape', ref('rows', 'columns', 'shape', 'length', 'head', 'tail')],
          ['Columns', ref('select', 'drop', 'rename', 'assign', 'reorder', 'cast')],
          [
            'Rows',
            ref('where', 'sort', 'unique', 'fill', 'fillDown', 'dropNull', 'sample', 'concat')
          ],
          [
            'Pick rows',
            ref(
              'slice',
              'skip',
              'first',
              'last',
              'find',
              'some',
              'every',
              'top',
              'bottom',
              'partition',
              'chunk'
            )
          ],
          ['Per row', ref('map', 'reduce', 'pluck', 'distinct')],
          [
            'Numbers',
            ref(
              'sum',
              'mean',
              'min',
              'max',
              'median',
              'count',
              'std',
              'variance',
              'mode',
              'quantile'
            )
          ],
          ['Stats', ref('describe', 'countBy', 'bins', 'rank', 'cumsum')],
          ['Groups', ref('groupBy', 'agg', 'having', 'count', 'get', 'each', 'map')],
          ['Joins', ref('leftJoin', 'innerJoin', 'rightJoin', 'fullJoin', 'crossJoin', 'lookup')],
          ['Sets', ref('union', 'intersect', 'except', 'diff')],
          [
            'Reshape',
            ref('pivot', 'melt', 'transpose', 'explode', 'split', 'combine', 'trim', 'replace')
          ],
          ['Out', ref('toObjects', 'toCsv', 'toJson', 'toMarkdown', 'toTsv')],
          [
            'Make one',
            ref('$Table.from', '$Table.fromCsv', '$Table.fromRows', '$Table.fromJson', '$csv.parse')
          ]
        ],
        { widths: [120, null] }
      )
    ]),
    callout(
      'tip',
      paragraph(
        'A table is not an array. It loops with ',
        code('for…of'),
        ', indexes with ',
        code('table[0]'),
        ', and spreads with ',
        code('[...table]'),
        '; use ',
        code('.rows'),
        ' for array methods it does not have.'
      )
    ),
    bulletList(
      'A method that names a column the table does not have throws, and says which.',
      'Repeated or blank headers become name_2, col3, and so on, so no column is lost.',
      'Values with a leading zero, such as 02134, stay text.'
    )
  )
}
