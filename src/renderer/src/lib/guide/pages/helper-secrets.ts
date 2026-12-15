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
  orderedList,
  paragraph,
  type DocJson
} from '@/lib/guide/kit'

export function helperSecrets(): DocJson {
  return doc(
    paragraph(
      'A secret is a value, such as an API key, that a script needs but that should never sit in a page. Paper seals secrets with your system keychain and hands them to scripts by name.'
    ),
    heading(2, 'Store one'),
    orderedList(
      1,
      'Right-click a space, or open its ••• menu, and choose Secrets.',
      'Choose New, give it a name such as API_KEY, and paste the value.',
      'Save secret. From then on the dialog shows only the name.'
    ),
    paragraph(
      'Secrets belong to a space. Turn on ',
      bold('Share with other spaces'),
      ' to let scripts elsewhere read them; it is off by default, and a key in the script’s own space wins when names collide.'
    ),
    heading(2, 'Use one'),
    codeBlock(
      'javascript',
      `const key = $secret("API_KEY")   // the value, or an error if there is none
const same = $secrets.API_KEY     // the same, as a property`
    ),
    paragraph(
      'Printing ',
      code('$secrets'),
      ' lists the names you can use, never the values. This runs safely whether or not you have stored any:'
    ),
    example(
      'names',
      `console.log($secrets)
try {
  $secret("GUIDE_EXAMPLE_KEY")
} catch (error) {
  console.log("As expected:", error.message)
}`
    ),
    heading(2, 'Kept out of sight'),
    bulletList(
      'A secret value of three or more characters is masked in logs, results, errors, saved pages, and run history. It shows as $secret(NAME).',
      'A value you change first, by slicing or encoding it, cannot be recognised and is not masked. Do not print secrets.',
      'Once saved, a value is never shown again, never reaches the editor, and is left out of backups and exports.',
      'If the keychain cannot seal values, Paper refuses to store secrets rather than keep them in plain text.'
    ),
    callout(
      'tip',
      paragraph(
        'The editor completes secret names inside ',
        code('$secret("…")'),
        ' and after ',
        code('$secrets.'),
        ', and flags a name that does not exist. It only ever sees names. ',
        guideLink('data'),
        ' has more on what Paper keeps and where.'
      )
    )
  )
}
