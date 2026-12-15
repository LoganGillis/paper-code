import {
  bold,
  callout,
  code,
  doc,
  guideLink,
  heading,
  highlight,
  italic,
  paragraph,
  strike,
  sub,
  sup,
  table,
  tableOfContents,
  textColor,
  underline,
  kbd,
  type DocJson
} from '@/lib/guide/kit'
import { HIGHLIGHT_COLORS, TEXT_COLORS } from '@/lib/markdown-doc'

const color = (label: string): string =>
  TEXT_COLORS.find((item) => item.label === label)?.value ?? ''
const wash = (label: string): string =>
  HIGHLIGHT_COLORS.find((item) => item.label === label)?.value ?? ''

export function writingFormatting(): DocJson {
  return doc(
    paragraph(
      'Select text and right-click it for the formatting menu: marks, colors, a link, and spelling suggestions when a word is misspelled. Most marks also have a key, and Markdown shortcuts work as you type.'
    ),
    tableOfContents(),
    heading(2, 'Marks'),
    table(
      [
        ['Mark', 'Looks like', 'Keys', 'Type'],
        ['Bold', [bold('bold')], [kbd('⌘B')], [code('**bold**')]],
        ['Italic', [italic('italic')], [kbd('⌘I')], [code('*italic*')]],
        ['Underline', [underline('underline')], [kbd('⌘U')], '—'],
        ['Strikethrough', [strike('struck')], [kbd('⌘⇧S')], [code('~~struck~~')]],
        ['Inline code', [code('code')], [kbd('⌘E')], [code('`code`')]],
        ['Superscript', ['x', sup('2')], [kbd('⌘.')], '—'],
        ['Subscript', ['H', sub('2'), 'O'], [kbd('⌘,')], '—']
      ],
      { widths: [140, 130, 110, null] }
    ),
    heading(2, 'Colors'),
    paragraph(
      'The right-click menu has five text colors and five highlights. Use them sparingly: ',
      textColor('rose', color('Rose')),
      ', ',
      textColor('amber', color('Amber')),
      ', ',
      textColor('sage', color('Sage')),
      ', ',
      textColor('sky', color('Sky')),
      ', ',
      textColor('lilac', color('Lilac')),
      ', and highlights such as ',
      highlight('amber', wash('Amber')),
      ' or ',
      highlight('sky', wash('Sky')),
      '.'
    ),
    heading(2, 'Markdown as you type'),
    table(
      [
        ['Type at the start of a line', 'You get'],
        [[code('# '), ' ', code('## '), ' ', code('### ')], 'Heading 1, 2, or 3'],
        [[code('- '), ' or ', code('* ')], 'Bulleted list'],
        [[code('1. ')], 'Numbered list'],
        [[code('[] '), ' or ', code('[x] ')], 'To-do, open or done'],
        [[code('> ')], 'Quote'],
        [[code('```')], 'Code block'],
        [[code('---')], 'Divider']
      ],
      { widths: [240, null] }
    ),
    paragraph(
      'Quotes and dashes turn typographic as you type: ',
      code('"quotes"'),
      ' become curly and ',
      code('->'),
      ' becomes an arrow.'
    ),
    paragraph(
      'Pasting works too. A range copied from a spreadsheet becomes a table, and text that is clearly Markdown becomes blocks.'
    ),
    heading(2, 'Blocks from the keyboard'),
    table(
      [
        ['Keys', 'Does'],
        [[kbd('⌘⌥1'), ' ', kbd('⌘⌥2'), ' ', kbd('⌘⌥3')], 'Heading 1, 2, or 3'],
        [[kbd('⌘⌥0')], 'Back to text'],
        [[kbd('⌘⇧8')], 'Bulleted list'],
        [[kbd('⌘⇧7')], 'Numbered list'],
        [[kbd('⌘⇧9')], 'To-do list'],
        [[kbd('⌘⇧B')], 'Quote'],
        [[kbd('⌘⌥C')], 'Code block'],
        [[kbd('⌘D')], 'Duplicate the block under the caret'],
        [[kbd('⇧↵')], 'Line break inside a block'],
        [[code('Tab'), ' ', kbd('⇧Tab')], 'Indent or outdent a list item']
      ],
      { widths: [240, null] }
    ),
    heading(2, 'Find'),
    paragraph(
      kbd('⌘F'),
      ' opens Find on any Markdown page, this one included. Enter jumps to the next match and ',
      kbd('⇧↵'),
      ' to the previous. Match case is a toggle on the bar.'
    ),
    callout(
      'tip',
      paragraph(guideLink('keyboard'), ' lists every shortcut in the app on one page.')
    )
  )
}
