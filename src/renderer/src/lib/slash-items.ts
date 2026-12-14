import type { Editor } from '@tiptap/react'
import {
  ChartColumn,
  ChevronRight,
  Columns2,
  Columns3,
  Columns4,
  Code,
  FileCode2,
  FilePlus2,
  FileSpreadsheet,
  Heading1,
  Heading2,
  Heading3,
  Image,
  Info,
  Link2,
  List,
  ListChecks,
  ListCollapse,
  ListOrdered,
  ListTree,
  Minus,
  Pilcrow,
  Play,
  Quote,
  Radical,
  Sigma,
  Table,
  CalendarDays,
  type LucideIcon
} from 'lucide-react'
import { todayIso } from '@/lib/inline-date'
import {
  insertBlock,
  insertCallout,
  insertColumns,
  insertTable,
  insertToggle
} from '@/lib/md-commands'
import type { SlashEntry } from '@/lib/slash-menu'

export type SlashActions = {
  /** Opens the equation editor to insert inline or block math. */
  editMath: (kind: 'inline' | 'block') => void
  /** Makes a page next to this one and links it here. */
  addSubPage: () => void
}

export type SlashItem = SlashEntry & {
  icon: LucideIcon
  run: (editor: Editor, actions: SlashActions) => void
}

const heading = (level: 1 | 2 | 3) => (editor: Editor) =>
  editor.chain().focus().toggleHeading({ level }).run()

export const SLASH_ITEMS: SlashItem[] = [
  {
    title: 'Text',
    group: 'Basic',
    hint: 'Plain paragraph',
    aliases: ['text', 'p', 'paragraph', 'plain'],
    icon: Pilcrow,
    run: (editor) => editor.chain().focus().setParagraph().run()
  },
  {
    title: 'Heading 1',
    group: 'Basic',
    hint: 'Large section title',
    aliases: ['h1', 'heading', 'title', '#'],
    icon: Heading1,
    run: heading(1)
  },
  {
    title: 'Heading 2',
    group: 'Basic',
    hint: 'Medium section title',
    aliases: ['h2', 'subheading', '##'],
    icon: Heading2,
    run: heading(2)
  },
  {
    title: 'Heading 3',
    group: 'Basic',
    hint: 'Small section title',
    aliases: ['h3', '###'],
    icon: Heading3,
    run: heading(3)
  },
  {
    title: 'Quote',
    group: 'Basic',
    hint: 'Set a passage apart',
    aliases: ['quote', 'blockquote', 'cite', '>'],
    icon: Quote,
    block: true,
    run: (editor) => editor.chain().focus().toggleBlockquote().run()
  },
  {
    title: 'Callout',
    group: 'Basic',
    hint: 'Note, tip, warning, or danger box',
    aliases: ['callout', 'note', 'tip', 'warning', 'danger', 'info', 'alert', 'admonition'],
    icon: Info,
    rich: true,
    block: true,
    run: (editor) => insertCallout(editor, 'note')
  },
  {
    title: 'Code block',
    group: 'Basic',
    hint: 'Highlighted code with a language',
    aliases: ['code', 'pre', 'fence', 'snippet', '```'],
    icon: Code,
    block: true,
    run: (editor) => editor.chain().focus().toggleCodeBlock().run()
  },
  {
    title: 'Divider',
    group: 'Basic',
    hint: 'A line between sections',
    aliases: ['divider', 'hr', 'rule', 'line', 'separator', '---'],
    icon: Minus,
    block: true,
    run: (editor) => editor.chain().focus().setHorizontalRule().run()
  },
  {
    title: 'Block equation',
    group: 'Basic',
    hint: 'Display math with LaTeX',
    aliases: ['math', 'equation', 'latex', 'katex', 'formula', '$$'],
    icon: Sigma,
    rich: true,
    block: true,
    run: (_editor, actions) => actions.editMath('block')
  },
  {
    title: 'Inline equation',
    group: 'Basic',
    hint: 'Math inside a sentence',
    aliases: ['inline math', 'math', 'equation', 'latex', 'tex'],
    icon: Radical,
    rich: true,
    run: (_editor, actions) => actions.editMath('inline')
  },
  {
    title: 'Date',
    group: 'Basic',
    hint: "Today's date, change it later",
    aliases: ['date', 'today', 'day', 'now', 'when'],
    icon: CalendarDays,
    rich: true,
    run: (editor) =>
      editor
        .chain()
        .focus()
        .insertContent([
          { type: 'inlineDate', attrs: { date: todayIso() } },
          { type: 'text', text: ' ' }
        ])
        .run()
  },
  {
    title: 'Bulleted list',
    group: 'Lists',
    hint: 'Simple list of points',
    aliases: ['ul', 'list', 'bullet', 'unordered', '-'],
    icon: List,
    block: true,
    run: (editor) => editor.chain().focus().toggleBulletList().run()
  },
  {
    title: 'Numbered list',
    group: 'Lists',
    hint: 'Steps in order',
    aliases: ['ol', 'number', 'ordered', 'steps', '1.'],
    icon: ListOrdered,
    block: true,
    run: (editor) => editor.chain().focus().toggleOrderedList().run()
  },
  {
    title: 'To-do list',
    group: 'Lists',
    hint: 'Tasks to check off',
    aliases: ['todo', 'task', 'checkbox', 'check', 'checklist', '[]'],
    icon: ListChecks,
    rich: true,
    block: true,
    run: (editor) => editor.chain().focus().toggleTaskList().run()
  },
  {
    title: 'Toggle list',
    group: 'Lists',
    hint: 'Hide details under a line',
    aliases: ['toggle', 'details', 'collapse', 'expand', 'fold', 'accordion'],
    icon: ListCollapse,
    rich: true,
    block: true,
    run: (editor) => insertToggle(editor)
  },
  {
    title: 'Toggle heading 1',
    group: 'Lists',
    hint: 'Large heading that folds',
    aliases: ['toggle h1', 'th1', 'fold heading'],
    icon: ChevronRight,
    rich: true,
    block: true,
    run: (editor) => insertToggle(editor, 1)
  },
  {
    title: 'Toggle heading 2',
    group: 'Lists',
    hint: 'Medium heading that folds',
    aliases: ['toggle h2', 'th2'],
    icon: ChevronRight,
    rich: true,
    block: true,
    run: (editor) => insertToggle(editor, 2)
  },
  {
    title: 'Toggle heading 3',
    group: 'Lists',
    hint: 'Small heading that folds',
    aliases: ['toggle h3', 'th3'],
    icon: ChevronRight,
    rich: true,
    block: true,
    run: (editor) => insertToggle(editor, 3)
  },
  {
    title: 'Image',
    group: 'Media',
    hint: 'Upload, paste, or drop a picture',
    aliases: ['image', 'img', 'picture', 'photo', 'screenshot', 'upload'],
    icon: Image,
    rich: true,
    block: true,
    run: (editor) => insertBlock(editor, { type: 'image' })
  },
  {
    title: 'Table',
    group: 'Media',
    hint: 'Rows and columns of text',
    aliases: ['table', 'grid', 'rows', 'columns', 'spreadsheet', 'tabular'],
    icon: Table,
    rich: true,
    block: true,
    run: (editor) => insertTable(editor)
  },
  {
    title: '2 columns',
    group: 'Layout',
    hint: 'Side by side blocks',
    aliases: ['columns', 'cols', 'split', 'side', 'layout', '2'],
    icon: Columns2,
    rich: true,
    block: true,
    layout: true,
    run: (editor) => insertColumns(editor, 2)
  },
  {
    title: '3 columns',
    group: 'Layout',
    hint: 'Three blocks across',
    aliases: ['columns', 'cols', 'layout', '3'],
    icon: Columns3,
    rich: true,
    block: true,
    layout: true,
    run: (editor) => insertColumns(editor, 3)
  },
  {
    title: '4 columns',
    group: 'Layout',
    hint: 'Four blocks across',
    aliases: ['columns', 'cols', 'layout', '4'],
    icon: Columns4,
    rich: true,
    block: true,
    layout: true,
    run: (editor) => insertColumns(editor, 4)
  },
  {
    title: 'Table of contents',
    group: 'Layout',
    hint: 'Links to the headings here',
    aliases: ['toc', 'contents', 'outline', 'index', 'headings'],
    icon: ListTree,
    rich: true,
    block: true,
    run: (editor) => insertBlock(editor, { type: 'tableOfContents' })
  },
  {
    title: 'Runnable script',
    group: 'Paper',
    hint: 'JavaScript or TypeScript you can run',
    aliases: ['run', 'js', 'ts', 'inline', 'script', 'javascript', 'typescript'],
    icon: FileCode2,
    rich: true,
    block: true,
    run: (editor) =>
      insertBlock(editor, { type: 'runnableCode', attrs: { language: 'javascript' } })
  },
  {
    title: 'Run a page',
    group: 'Paper',
    hint: 'Play button for a script page',
    aliases: ['play', 'remote', 'script', 'button'],
    icon: Play,
    rich: true,
    block: true,
    run: (editor) => insertBlock(editor, { type: 'scriptRun' })
  },
  {
    title: 'CSV preview',
    group: 'Paper',
    hint: 'Show a CSV page in place',
    aliases: ['csv', 'data', 'sheet', 'embed'],
    icon: FileSpreadsheet,
    rich: true,
    block: true,
    run: (editor) => insertBlock(editor, { type: 'csvEmbed' })
  },
  {
    title: 'Chart',
    group: 'Paper',
    hint: 'Plot a CSV page',
    aliases: ['chart', 'graph', 'plot', 'viz', 'bar', 'line'],
    icon: ChartColumn,
    rich: true,
    block: true,
    run: (editor) => insertBlock(editor, { type: 'chartEmbed' })
  },
  {
    title: 'Page link',
    group: 'Paper',
    hint: 'Link to another page',
    aliases: ['link', 'page', 'ref', 'mention', '[['],
    icon: Link2,
    rich: true,
    run: (editor) => editor.chain().focus().insertContent({ type: 'pageLink' }).run()
  },
  {
    title: 'Sub-page',
    group: 'Paper',
    hint: 'New page next to this one, linked here',
    aliases: ['page', 'subpage', 'new page', 'child', 'nest'],
    icon: FilePlus2,
    rich: true,
    run: (_editor, actions) => actions.addSubPage()
  }
]
