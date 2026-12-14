import { describe, expect, it } from 'vitest'
import { docToMarkdown, markdownToDoc } from '@shared/markdown-transfer'
import * as b from '@/lib/doc-build'
import { HIGHLIGHT_COLORS, TEXT_COLORS, docProblem } from '@/lib/markdown-doc'
import { paperDocSchema } from '@/lib/testing/doc-schema'

const schema = paperDocSchema()
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

/** A doc with every block and mark the builders make. */
function everything(): b.DocJson {
  return b.doc(
    b.heading(1, 'Every block'),
    b.tableOfContents(),
    b.paragraph(
      'Plain, ',
      b.bold('bold'),
      ', ',
      b.italic('italic'),
      ', ',
      b.strike('struck'),
      ', ',
      b.underline('under'),
      ', ',
      b.code('code()'),
      ', ',
      b.link('a link', 'https://example.com'),
      ', H',
      b.sub('2'),
      'O, x',
      b.sup('2'),
      ', ',
      b.textColor('rose', TEXT_COLORS[1].value),
      ', ',
      b.highlight('marked', HIGHLIGHT_COLORS[2].value),
      ', ',
      b.bold(b.italic('both')),
      b.hardBreak(),
      'see ',
      b.pageLink('page-1'),
      ', ',
      b.inlineMath('a^2 + b^2'),
      ' on ',
      b.inlineDate('2026-12-14')
    ),
    b.heading(2, 'Lists'),
    b.bulletList('one', { text: ['two'], children: [b.bulletList('nested')] }),
    b.orderedList(3, 'three', 'four'),
    b.taskList(b.todo('open'), b.todo([b.bold('done')], true, [b.taskList(b.todo('child'))])),
    b.quote(b.paragraph('Quoted')),
    b.callout('tip', b.paragraph('A tip'), b.bulletList('with a list')),
    b.toggle('Toggle', [b.paragraph('Hidden')]),
    b.toggle('Toggle heading', [b.paragraph('Open body')], { level: 2, open: true }),
    b.table(
      [
        ['Region', 'Total'],
        ['North', [b.bold('4,200')]],
        ['South', '3,150']
      ],
      { align: [null, 'right'], widths: [160, null] }
    ),
    b.codeBlock('typescript', 'const x: number = 1'),
    b.runnableCode('console.log($today)', 'typescript', 'block-1'),
    b.csvEmbed('page-csv'),
    b.chartEmbed('page-csv', { kind: 'line', x: 'date', y: 'total' }),
    b.scriptRun('page-script'),
    b.image(PNG, { alt: 'A dot', caption: 'One pixel', width: 240, align: 'left' }),
    b.columns([b.paragraph('Left')], [b.heading(3, 'Right'), b.bulletList('item')]),
    b.blockMath('\\int_0^1 x\\,dx'),
    b.pageLinkBlock('page-2'),
    b.divider(),
    b.paragraph('End')
  )
}

function canonical(json: unknown): unknown {
  const node = schema.nodeFromJSON(json)
  node.check()
  return node.toJSON()
}

describe('doc builders', () => {
  it('build a doc the editor schema accepts', () => {
    const built = everything()
    expect(docProblem(schema, built)).toBeNull()
    expect(() => canonical(built)).not.toThrow()
  })

  it('use every node and mark the editor knows', () => {
    const seen = new Set<string>()
    const walk = (node: Record<string, unknown>): void => {
      seen.add(String(node.type))
      for (const mark of (node.marks as Array<{ type: string }> | undefined) ?? [])
        seen.add(mark.type)
      for (const child of (node.content as Array<Record<string, unknown>> | undefined) ?? [])
        walk(child)
    }
    walk(everything() as unknown as Record<string, unknown>)
    const known = [...Object.keys(schema.nodes), ...Object.keys(schema.marks)].filter(
      (name) => name !== 'text' || seen.has('text')
    )
    expect(known.filter((name) => !seen.has(name))).toEqual([])
  })

  it('survive a Markdown round trip', () => {
    const json = JSON.stringify(everything())
    const back = markdownToDoc(docToMarkdown(json))
    expect(canonical(JSON.parse(back))).toEqual(canonical(everything()))
  })

  it('make an empty doc hold a paragraph', () => {
    expect(b.doc()).toEqual({ type: 'doc', content: [{ type: 'paragraph' }] })
    expect(b.paragraph('', 'x')).toEqual(b.paragraph('x'))
  })
})
