import {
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

export function helperJson(): DocJson {
  return doc(
    paragraph(
      code('$json("title")'),
      ' loads a JSON page as its parsed value: objects, lists, strings, numbers. ',
      code('import data from "title"'),
      ' does the same. An empty or broken page throws with the line and column of the problem.'
    ),
    tableOfContents(),
    heading(2, 'Parse and print'),
    paragraph(
      code('$json.parse'),
      ' is forgiving: it reads comments, trailing commas, and single quotes. ',
      code('$json.stringify'),
      ' writes tables as rows and dates as ISO text.'
    ),
    example(
      'parse',
      `const value = $json.parse("{ 'items': [{ 'name': 'tea' }], }")
console.log($json.stringify(value))
$json.get(value, "items[0].name")`
    ),
    heading(2, 'Reach into a value'),
    paragraph(
      code('get'),
      ' reads a path such as ',
      code('"a.b[0]"'),
      ' and takes a fallback for when it is missing. ',
      code('set'),
      ' returns a copy with one value changed. Neither changes the value you pass in.'
    ),
    example(
      'paths',
      `const settings = { theme: { mode: "dark" }, recent: ["orders"] }
console.log($json.get(settings, "theme.mode"))
console.log($json.get(settings, "theme.font", "Inter"))
const next = $json.set(settings, "recent[1]", "products")
console.log(settings.recent, "→", next.recent)
$json.paths(next)`
    ),
    heading(2, 'Compare'),
    paragraph(
      code('equal'),
      ' compares two values deeply, and ',
      code('diff'),
      ' lists every path that changed with what it was and what it became.'
    ),
    example('diff', `$json.diff({ a: 1, b: [1, 2] }, { a: 2, b: [1, 2, 3] })`),
    heading(2, 'Reshape'),
    example(
      'reshape',
      `const order = { id: 1001, customer: { name: "Northwind", region: "East" }, lines: 2 }
console.log($json.pick(order, "id", "lines"))
console.log($json.flatten(order))
console.log($json.merge(order, { customer: { region: "North" } }))
$json.sortKeys({ b: 2, a: 1, c: { z: 1, y: 2 } })`
    ),
    heading(2, 'Tables and JSON'),
    paragraph(
      code('$json.toTable'),
      ' turns a list of records into a ',
      code('$Table'),
      ', so every table method works on JSON data. A table goes back with ',
      code('toObjects'),
      ' or ',
      code('toJson'),
      '.'
    ),
    example(
      'table',
      `const team = [
  { name: "Ada", role: "lead", hours: 32 },
  { name: "Bo", role: "dev", hours: 40 },
  { name: "Cy", role: "dev", hours: 24 }
]
$json.toTable(team).groupBy("role").agg({ hours: "sum" })`
    ),
    heading(2, 'Every tool'),
    table(
      [
        ['Tool', 'Does'],
        [
          [code('parse(text)')],
          'Reads JSON, forgiving comments, trailing commas, and single quotes'
        ],
        [[code('stringify(value, indent = 2)')], 'Writes JSON text'],
        [[code('get(value, path, fallback?)')], 'Reads a path'],
        [[code('set(value, path, next)')], 'A copy with one path changed'],
        [[code('pick'), ' ', code('omit')], 'A copy with only, or without, some keys'],
        [[code('merge(...objects)')], 'Deep merge; lists are replaced'],
        [[code('clone'), ' ', code('equal')], 'Deep copy and deep compare'],
        [[code('diff(a, b)')], 'What changed, path by path'],
        [[code('flatten'), ' ', code('unflatten')], 'To and from keys like a.b and a[0]'],
        [[code('sortKeys'), ' ', code('paths')], 'Ordered keys; every path in a value'],
        [[code('toTable(value)')], 'A $Table from a list of records']
      ],
      { widths: [230, null] }
    ),
    callout(
      'tip',
      paragraph(
        'To write JSON back as a page, use ',
        code('$json.save'),
        '. See ',
        guideLink('helpers/saving'),
        '.'
      )
    )
  )
}
