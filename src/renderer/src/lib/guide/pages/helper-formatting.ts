import {
  callout,
  code,
  doc,
  example,
  heading,
  paragraph,
  table,
  type DocJson
} from '@/lib/guide/kit'

export function helperFormatting(): DocJson {
  return doc(
    paragraph(
      'Scripts have no ',
      code('Intl'),
      ' and no locale formatting, so ',
      code('toLocaleString'),
      ' will not help. ',
      code('$fmt'),
      ' covers the everyday cases with plain, predictable rules.'
    ),
    heading(2, 'Numbers'),
    example(
      'numbers',
      `console.log($fmt.number(1234.5))
console.log($fmt.number(1234.5678, 2))
console.log($fmt.money(1520, "$", 2))
console.log($fmt.percent(0.125, 1))
console.log($fmt.compact(1520), $fmt.compact(2400000))
$fmt.round(0.1 + 0.2, 2)`
    ),
    heading(2, 'Sizes and time'),
    example(
      'sizes',
      `console.log($fmt.bytes(1536), $fmt.bytes(5242880))
$fmt.duration(3_900_000)`
    ),
    heading(2, 'Words'),
    example(
      'words',
      `const regions = $csv("orders").distinct("region")
console.log($fmt.list(regions))
console.log($fmt.plural(regions.length, "region"), "and", $fmt.plural(1, "order"))
console.log($fmt.ordinal(22), $fmt.pad(7, 3, "0"))
console.log($fmt.truncate("A long product description that goes on", 20))
console.log($fmt.slug("Q1 Sales: East & West"))
$fmt.title("cedar tea, loose leaf")`
    ),
    heading(2, 'Every formatter'),
    table(
      [
        ['Call', 'Gives'],
        [[code('number(1234.5)')], '1,234.5'],
        [[code('money(1520, "$", 2)')], '$1,520.00'],
        [[code('percent(0.125, 1)')], '12.5%'],
        [[code('compact(1520)')], '1.5K'],
        [[code('bytes(1536)')], '1.5 KB'],
        [[code('duration(3900000)')], '1h 5m'],
        [[code('round(0.1 + 0.2, 2)')], '0.3'],
        [[code('plural(3, "order")')], '3 orders'],
        [[code('ordinal(22)')], '22nd'],
        [[code('pad(7, 3, "0")')], '007'],
        [[code('truncate(text, 40)')], 'Cut to 40 characters with an ellipsis'],
        [[code('list(["a", "b", "c"])')], 'a, b and c'],
        [[code('slug("Q1 Sales")')], 'q1-sales'],
        [[code('title("cedar tea")')], 'Cedar Tea']
      ],
      { widths: [230, null] }
    ),
    callout(
      'note',
      paragraph(
        'Each formatter returns text. Format at the end, after the maths, so sums and sorts still see numbers.'
      )
    )
  )
}
