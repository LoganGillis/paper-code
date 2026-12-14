import { getSchema, Mark, Node } from '@tiptap/core'
import type { Schema } from '@tiptap/pm/model'
import StarterKit from '@tiptap/starter-kit'
import { richSchemaExtensions } from '@/lib/md-schema'

/**
 * The full Markdown editor's schema for specs: the rich blocks from `md-schema.ts` plus
 * stand-ins with the same names and attributes for the nodes whose views need React.
 */
export function paperDocSchema(): Schema {
  return getSchema([
    StarterKit.configure({ heading: { levels: [1, 2, 3] } }),
    Node.create({
      name: 'runnableCode',
      group: 'block',
      content: 'text*',
      marks: '',
      code: true,
      addAttributes: () => ({ language: { default: 'javascript' }, blockId: { default: null } })
    }),
    Node.create({
      name: 'csvEmbed',
      group: 'block',
      atom: true,
      addAttributes: () => ({ pageId: { default: '' } })
    }),
    Node.create({
      name: 'scriptRun',
      group: 'block',
      atom: true,
      addAttributes: () => ({ pageId: { default: '' } })
    }),
    Node.create({
      name: 'chartEmbed',
      group: 'block',
      atom: true,
      addAttributes: () => ({
        pageId: { default: '' },
        kind: { default: '' },
        x: { default: '' },
        y: { default: '' }
      })
    }),
    Node.create({
      name: 'pageLink',
      group: 'inline',
      inline: true,
      atom: true,
      addAttributes: () => ({ pageId: { default: '' } })
    }),
    Mark.create({ name: 'textColor', addAttributes: () => ({ color: { default: null } }) }),
    Mark.create({ name: 'highlightColor', addAttributes: () => ({ color: { default: null } }) }),
    ...richSchemaExtensions()
  ])
}
