import { Extension, Mark, Node, mergeAttributes, type AnyExtension } from '@tiptap/core'
import { Details, DetailsContent, DetailsSummary } from '@tiptap/extension-details'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { BlockMath, InlineMath } from '@tiptap/extension-mathematics'
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table'
import {
  calloutKind,
  imageAlign,
  imageWidth,
  isImageSrc,
  isoDate,
  toggleLevel
} from '@shared/markdown-attrs'

// Schema-only definitions of the rich Markdown blocks. The editor adds node views on top with
// `extend`, so the schema here and the editor's are the same and specs can build it without React.

export const Callout = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,

  addAttributes() {
    return {
      kind: {
        default: 'note',
        parseHTML: (element) => calloutKind(element.getAttribute('data-kind')),
        renderHTML: (attributes) => ({ 'data-kind': calloutKind(attributes.kind) })
      }
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-type="callout"]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'callout' }), 0]
  }
})

export const Columns = Node.create({
  name: 'columns',
  group: 'block',
  content: 'column{2,4}',
  defining: true,
  isolating: true,

  parseHTML() {
    return [{ tag: 'div[data-type="columns"]' }]
  },

  renderHTML({ HTMLAttributes, node }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, { 'data-type': 'columns', 'data-count': node.childCount }),
      0
    ]
  }
})

export const Column = Node.create({
  name: 'column',
  content: 'block+',
  isolating: true,

  parseHTML() {
    return [{ tag: 'div[data-type="column"]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'column' }), 0]
  }
})

export const TableOfContents = Node.create({
  name: 'tableOfContents',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  parseHTML() {
    return [{ tag: 'div[data-type="tableOfContents"]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'tableOfContents' })]
  }
})

export const InlineDate = Node.create({
  name: 'inlineDate',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      date: {
        default: '',
        parseHTML: (element) => isoDate(element.getAttribute('datetime')) ?? '',
        renderHTML: (attributes) => ({ datetime: isoDate(attributes.date) ?? '' })
      }
    }
  },

  parseHTML() {
    return [{ tag: 'time[datetime]' }]
  },

  renderHTML({ HTMLAttributes, node }) {
    return [
      'time',
      mergeAttributes(HTMLAttributes, { 'data-type': 'inlineDate' }),
      isoDate(node.attrs.date) ?? ''
    ]
  },

  renderText({ node }) {
    return isoDate(node.attrs.date) ?? ''
  }
})

export const PaperImage = Node.create({
  name: 'image',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,

  addAttributes() {
    return {
      src: {
        default: '',
        parseHTML: (element) => {
          const src = element.getAttribute('src')
          return isImageSrc(src) ? src : ''
        },
        renderHTML: (attributes) => (isImageSrc(attributes.src) ? { src: attributes.src } : {})
      },
      alt: {
        default: '',
        parseHTML: (element) => element.getAttribute('alt') ?? '',
        renderHTML: (attributes) => (attributes.alt ? { alt: String(attributes.alt) } : {})
      },
      caption: {
        default: '',
        parseHTML: (element) =>
          element.closest('figure')?.querySelector('figcaption')?.textContent?.trim() ??
          element.getAttribute('title') ??
          '',
        renderHTML: (attributes) =>
          attributes.caption ? { title: String(attributes.caption) } : {}
      },
      width: {
        default: null,
        parseHTML: (element) => imageWidth(element.getAttribute('width')),
        renderHTML: (attributes) => {
          const width = imageWidth(attributes.width)
          return width ? { width: String(width) } : {}
        }
      },
      align: {
        default: 'center',
        parseHTML: (element) => imageAlign(element.getAttribute('data-align')),
        renderHTML: (attributes) => ({ 'data-align': imageAlign(attributes.align) })
      }
    }
  },

  parseHTML() {
    // Only images already inside the document: nothing is fetched from elsewhere.
    return [
      {
        tag: 'img[src]',
        getAttrs: (element) => (isImageSrc(element.getAttribute('src')) ? null : false)
      }
    ]
  },

  renderHTML({ HTMLAttributes }) {
    return ['img', HTMLAttributes]
  }
})

export const Subscript = Mark.create({
  name: 'subscript',
  excludes: 'superscript',
  parseHTML() {
    return [{ tag: 'sub' }, { style: 'vertical-align=sub' }]
  },
  renderHTML() {
    return ['sub', 0]
  },
  addKeyboardShortcuts() {
    return { 'Mod-,': () => this.editor.commands.toggleMark(this.name) }
  }
})

export const Superscript = Mark.create({
  name: 'superscript',
  excludes: 'subscript',
  parseHTML() {
    return [{ tag: 'sup' }, { style: 'vertical-align=super' }]
  },
  renderHTML() {
    return ['sup', 0]
  },
  addKeyboardShortcuts() {
    return { 'Mod-.': () => this.editor.commands.toggleMark(this.name) }
  }
})

/** Table cells hold paragraphs only, so every table can be written as a Markdown table. */
export const PaperTableCell = TableCell.extend({ content: 'paragraph+' })
export const PaperTableHeader = TableHeader.extend({ content: 'paragraph+' })

export const PaperTaskItem = TaskItem.configure({ nested: true })

/**
 * A toggle; `level` makes its summary a heading (a toggle heading). `open` is kept in the doc
 * while editing; a read-only editor opens and closes toggles without changing it.
 */
export const PaperDetails = Details.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      level: {
        default: null,
        parseHTML: (element) => toggleLevel(element.getAttribute('data-level')),
        renderHTML: (attributes) => {
          const level = toggleLevel(attributes.level)
          return level ? { 'data-level': String(level) } : {}
        }
      }
    }
  }
}).configure({ persist: true })

/**
 * The page's cover, kept on the doc so it travels with the page's text and its versions. Saved
 * only when set (see `docJson`), so pages without one keep their stored shape.
 */
export const DocCover = Extension.create({
  name: 'docCover',
  addGlobalAttributes() {
    return [
      {
        types: ['doc'],
        attributes: {
          cover: { default: null, parseHTML: () => null, renderHTML: () => ({}) }
        }
      }
    ]
  }
})

export { DetailsContent, DetailsSummary, InlineMath, BlockMath, Table, TableRow, TaskList }

/** The rich block extensions without node views, in the editor's order. */
export function richSchemaExtensions(): AnyExtension[] {
  return [
    TaskList,
    PaperTaskItem,
    Table.configure({ resizable: true, cellMinWidth: 60, allowTableNodeSelection: true }),
    TableRow,
    PaperTableHeader,
    PaperTableCell,
    PaperDetails,
    DetailsSummary,
    DetailsContent,
    Callout,
    Columns,
    Column,
    PaperImage,
    TableOfContents,
    InlineDate,
    InlineMath,
    BlockMath,
    Subscript,
    Superscript
  ]
}
