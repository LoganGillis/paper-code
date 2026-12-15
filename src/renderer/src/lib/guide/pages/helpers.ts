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
  type DocJson
} from '@/lib/guide/kit'

export function helpersPage(): DocJson {
  return doc(
    paragraph(
      'Every script and runnable block starts with a small standard library. Each name starts with ',
      code('$'),
      ', so it never clashes with your own variables, and the editor completes and explains all of them.'
    ),
    table(
      [
        ['Page', 'Helpers', 'For'],
        [
          [guideLink('helpers/dates')],
          [code('$today'), ' ', code('$date'), ' ', code('$now')],
          'Calendar days and times'
        ],
        [
          [guideLink('helpers/tables')],
          [code('$csv'), ' ', code('$Table')],
          'Loading and shaping tables'
        ],
        [[guideLink('helpers/json')], [code('$json')], 'Loading and querying JSON'],
        [
          [guideLink('helpers/saving')],
          [code('$csv.save'), ' ', code('$json.save')],
          'Writing pages from a script'
        ],
        [[guideLink('helpers/formatting')], [code('$fmt')], 'Numbers, money, sizes, lists'],
        [
          [guideLink('helpers/secrets')],
          [code('$secret'), ' ', code('$secrets')],
          'API keys you have stored'
        ]
      ],
      { widths: [200, 200, null] }
    ),
    heading(2, 'A quick tour'),
    paragraph('Run this. It uses one helper from each family.'),
    example(
      'tour',
      `const orders = $csv("orders")
const paid = orders.where("status", "paid")
console.log("Today is", $today.format("dddd D MMMM"))
console.log("Paid orders:", $fmt.plural(paid.length, "order"))
console.log("Regions:", $fmt.list(orders.distinct("region")))
console.log("As JSON:", $json.stringify(paid.first(), 0))
paid.groupBy("region").agg({ qty: "sum" }).sort("qty", "desc")`
    ),
    heading(2, 'Good to know'),
    bulletList(
      {
        text: [
          'Dates are ',
          code('$Date'),
          ' values, not the built-in ',
          code('Date'),
          '. They never change in place: every method returns a new one.'
        ]
      },
      { text: ['Weeks start on ', bold('Monday'), '.'] },
      {
        text: [
          'A ',
          code('$Table'),
          ' is not an array. It loops, indexes, and spreads like one; use ',
          code('.rows'),
          ' when you need a real array.'
        ]
      },
      {
        text: [
          'There is no ',
          code('Intl'),
          ' and no locale formatting in scripts. ',
          code('$fmt'),
          ' fills that gap.'
        ]
      }
    ),
    callout(
      'note',
      paragraph(
        'Examples in the Guide read the Guide’s own ',
        code('orders'),
        ' and ',
        code('products'),
        ' tables. Copy one into a script of your own and it reads your pages with those titles instead.'
      )
    )
  )
}
