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
  tableOfContents,
  kbd,
  type DocJson
} from '@/lib/guide/kit'

export function jsonPage(): DocJson {
  return doc(
    paragraph(
      'A JSON page holds data: settings, an API response, a list of records. Paper shows it three ways and keeps the text exactly as you leave it.'
    ),
    tableOfContents(),
    heading(2, 'Views'),
    table(
      [
        ['View', 'Shows', 'Best for'],
        ['Text', 'The JSON itself, highlighted', 'Writing and pasting'],
        ['Tree', 'Keys and values you can fold', 'Finding your way in deep data'],
        ['Table', 'A list of records as rows', 'Reading records side by side']
      ],
      { widths: [100, 220, null] }
    ),
    paragraph(
      'Tree and Table need valid JSON. When the data is not a list of records, Table offers ',
      bold('Show the tree'),
      ' instead.'
    ),
    heading(2, 'Tools'),
    table(
      [
        ['Tool', 'Keys', 'Does'],
        ['Paste', '—', 'Pastes JSON from the clipboard, checking it first'],
        ['Format', [kbd('⌥⇧F')], 'Indents with 2 spaces, 4 spaces, or tabs'],
        ['Minify', [kbd('⌥⇧M')], 'Puts it all on one line'],
        ['Sort keys', [kbd('⌥⇧S')], 'Orders every object by key'],
        ['Escape selection', '—', 'Turns the selected text into a JSON string'],
        ['Unescape selection', '—', 'Turns a JSON string back into text']
      ],
      { widths: [150, 90, null] }
    ),
    paragraph(
      bold('Paste'),
      ' is careful. Text that is almost JSON (comments, trailing commas, single quotes) opens a preview so you can paste it as JSON or as text. Text shaped like a table can become a new CSV page instead. Format tells you first when it would change what the data means, and every tool offers Undo while the text is still what it wrote.'
    ),
    heading(2, 'The status line'),
    bulletList(
      'On the left: Valid JSON, Empty, or Not valid JSON. For an error it gives the line and column; click it to jump there.',
      'On the right: the path of the value under the caret, such as items[0].name. Click it to copy the path.'
    ),
    heading(2, 'The tree'),
    paragraph(
      'Filter keys and values from the box at the top, or press ',
      code('/'),
      '. Arrows move, ',
      code('→'),
      ' and ',
      code('←'),
      ' open and close, and Enter or Space toggles. ',
      kbd('⌘C'),
      ' copies a value and ',
      kbd('⌘⇧C'),
      ' its path. Right-click a row for the same and more.'
    ),
    heading(2, 'From a script'),
    paragraph(
      'A script reads a JSON page with ',
      code('$json("title")'),
      ' or ',
      code('import data from "title"'),
      ' and gets the parsed value. ',
      code('$json'),
      ' also has tools for values you already hold:'
    ),
    example(
      'json-page',
      `const text = \`{
  // Paper reads comments and trailing commas here
  "team": [{ "name": "Ada", "role": "lead" }, { "name": "Bo", "role": "dev" }],
}\`
const data = $json.parse(text)
console.log($json.get(data, "team[0].name"))
$json.toTable(data.team)`
    ),
    codeBlock(
      'json',
      `{
  "team": [
    { "name": "Ada", "role": "lead" },
    { "name": "Bo", "role": "dev" }
  ]
}`
    ),
    callout(
      'tip',
      paragraph(
        'Convert to in the page menu turns a JSON list of records into a CSV page, and back. See ',
        guideLink('tools'),
        ' and ',
        guideLink('helpers/json'),
        '.'
      )
    )
  )
}
