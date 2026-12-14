import {
  GUIDE_ORDERS_ID,
  GUIDE_PRODUCTS_ID,
  bold,
  bulletList,
  callout,
  chartEmbed,
  code,
  doc,
  example,
  guideLink,
  heading,
  paragraph,
  table,
  type DocJson
} from '@/lib/guide/kit'

export function tableCharts(): DocJson {
  return doc(
    paragraph(
      'Every CSV page can be drawn as a chart. Switch the bar from Table to Chart, pick the columns, and the chart follows the data as it changes. The view you leave a page in is remembered.'
    ),
    heading(2, 'Kinds'),
    table(
      [
        ['Kind', 'Good for'],
        ['Bar', 'Comparing groups. Can be stacked or drawn sideways.'],
        ['Line', 'Change over time.'],
        ['Area', 'Totals over time. Can be stacked.'],
        ['Pie, Donut', 'Parts of a whole, with few parts.'],
        ['Scatter', 'Two numbers against each other.']
      ],
      { widths: [140, null] }
    ),
    heading(2, 'Choosing columns'),
    bulletList(
      {
        text: [
          bold('X'),
          ' is what to group by: a date or a text column. Pie and donut call it Label.'
        ]
      },
      {
        text: [
          bold('Series'),
          ' is one or more number columns to plot. Pie and donut call it Value.'
        ]
      },
      {
        text: [
          bold('Aggregate'),
          ' decides how rows that share an X are combined: Sum, Average, Count, Min, or Max.'
        ]
      },
      'With many distinct X values the chart shows the first ones and says how many it left out.'
    ),
    paragraph(
      'A chart picks sensible defaults: a date column for X makes a line chart, anything else a bar chart, and the first number column is the series.'
    ),
    heading(2, 'Examples'),
    paragraph('Quantity by region, summed:'),
    chartEmbed(GUIDE_ORDERS_ID, { kind: 'bar', x: 'region', y: 'qty' }),
    paragraph('Quantity by day:'),
    chartEmbed(GUIDE_ORDERS_ID, { kind: 'line', x: 'date', y: 'qty' }),
    paragraph('Unit price by product:'),
    chartEmbed(GUIDE_PRODUCTS_ID, { kind: 'bar', x: 'product', y: 'unit_price' }),
    heading(2, 'Charts in notes'),
    paragraph(
      'Type ',
      code('/chart'),
      ' in a Markdown page and choose a CSV page. The chart keeps the kind and columns you set, and updates when the table does. ',
      bold('Copy image'),
      ' puts a picture of a chart on the clipboard.'
    ),
    heading(2, 'Chart a summary'),
    paragraph(
      'To chart something the table does not hold directly, make it with a script and save it as a page, then chart that page. This example only shows the summary; ',
      guideLink('helpers/saving'),
      ' shows how to save it.'
    ),
    example(
      'charts-summary',
      `const byCategory = $csv("orders")
  .lookup($csv("products"), "sku", "category", "unit_price")
  .assign({ revenue: (row) => row.qty * row.unit_price })
  .groupBy("category")
  .agg({ revenue: "sum" })
  .sort("revenue", "desc")
byCategory`
    ),
    callout(
      'note',
      paragraph(
        'Charts are drawn by Paper itself, with no chart library and nothing loaded from the web.'
      )
    )
  )
}
