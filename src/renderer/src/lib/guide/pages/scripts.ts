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

export function scriptsPage(): DocJson {
  return doc(
    paragraph(
      'A script page holds JavaScript or TypeScript that you run. Scripts read your other pages by title, work on them with the ',
      guideLink('helpers'),
      ', and print what they find. They can also save new CSV and JSON pages.'
    ),
    tableOfContents(),
    heading(2, 'Running'),
    bulletList(
      'Make a page with New JavaScript or New TypeScript.',
      { text: ['Press Run or ', kbd('⌘↵'), '. Holding the keys down does not repeat the run.'] },
      'The output panel shows what the script printed and the value it ended with.'
    ),
    example(
      'scripts-first',
      `const orders = $csv("orders")
console.log(\`\${orders.length} orders, \${orders.sum("qty")} items\`)
orders.where("status", "pending").select("order_id", "customer", "sku")`
    ),
    paragraph(
      'The last line has no ',
      code('console.log'),
      ', yet it shows up. A script ends with a ',
      bold('result'),
      ': the value of its last expression. If there is none, the result is the default export, then the other exports. A promise is awaited first.'
    ),
    heading(2, 'Where scripts run'),
    paragraph(
      'Each run gets a fresh, separate process with its own small JavaScript engine. It is not the app and not Node.js, which keeps your pages and your computer safe from a script that goes wrong.'
    ),
    table(
      [
        ['A script can', 'A script cannot'],
        ['Read pages in any space by title', 'Reach the network'],
        ['Save CSV and JSON pages next to it', 'Read or write files on disk'],
        ['Use timers, promises, and async code', 'Use Node.js modules, or import() at run time'],
        ['Read secrets you have stored', 'Use Intl or locale formatting; use $fmt']
      ],
      { widths: [null, null] }
    ),
    bulletList(
      'A run stops after 8 seconds, even in a loop. What it printed so far is kept.',
      'Three scripts can run at once and six more wait their turn.',
      'Output is capped at 2,000 lines, and tables show at most 1,000 rows.'
    ),
    heading(2, 'TypeScript'),
    paragraph(
      'TypeScript pages run the same way. Types are removed before the run and are not checked, so they help you read and complete code but never stop a run.'
    ),
    codeBlock(
      'typescript',
      `type Line = { sku: string; qty: number }

const lines: Line[] = $csv("orders").select("sku", "qty").rows
export default lines.filter((line) => line.qty > 2).length`
    ),
    heading(2, 'Help while you type'),
    paragraph(
      'The editor knows the data a script loads. It completes page titles inside ',
      code('$csv("…")'),
      ', column names in ',
      code('where'),
      ' and ',
      code('sort'),
      ', the values in a column, JSON keys, and every helper, each with a short description.'
    ),
    bulletList(
      'Hover a name to see its type, a column to see its values, or a helper to see its docs.',
      'While you type a call, the arguments are listed with the current one marked.',
      'A quiet underline flags a page, column, secret, or date unit that does not exist.',
      'Typing the title of a page offers to add the import line for you.'
    ),
    heading(2, 'Finding and changing code'),
    paragraph(
      kbd('⌘F'),
      ' finds and ',
      kbd('⌘H'),
      ' finds and replaces. Right-click a name to rename it everywhere or go to where it is defined.'
    ),
    callout(
      'tip',
      paragraph(
        'A script does not need its own page. A runnable block in a note runs the same way; see ',
        guideLink('writing/links'),
        '. Next: ',
        guideLink('scripts/imports'),
        ' and ',
        guideLink('scripts/output'),
        '.'
      )
    )
  )
}
