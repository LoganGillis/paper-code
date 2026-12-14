import { getSchema, Mark, Node } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { describe, expect, it } from 'vitest'
import { richSchemaExtensions } from '@/lib/md-schema'
import { docToMarkdown, markdownToDoc } from './markdown-transfer'

type Json = Record<string, unknown>

// Mirrors the editor's extensions (markdown-editor.tsx and md-*.tsx).
const schema = getSchema([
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

const doc = (...content: Json[]): string => JSON.stringify({ type: 'doc', content })
const p = (...content: Json[]): Json =>
  content.length ? { type: 'paragraph', content } : { type: 'paragraph' }
const t = (text: string, ...marks: Array<string | Json>): Json =>
  marks.length
    ? {
        type: 'text',
        text,
        marks: marks.map((mark) => (typeof mark === 'string' ? { type: mark } : mark))
      }
    : { type: 'text', text }
const br: Json = { type: 'hardBreak' }
const item = (...content: Json[]): Json => ({ type: 'listItem', content })
const bullets = (...items: Json[]): Json => ({ type: 'bulletList', content: items })
const numbers = (start: number, ...items: Json[]): Json => ({
  type: 'orderedList',
  attrs: { start },
  content: items
})
const quote = (...content: Json[]): Json => ({ type: 'blockquote', content })
const tasks = (...items: Json[]): Json => ({ type: 'taskList', content: items })
const task = (checked: boolean, ...content: Json[]): Json => ({
  type: 'taskItem',
  attrs: { checked },
  content
})
const cell =
  (type: string) =>
  (text: string, attrs: Json = {}): Json => ({
    type,
    ...(Object.keys(attrs).length ? { attrs } : {}),
    content: [text ? p(...markdownText(text)) : p()]
  })
// Cell text is written as Markdown and read back, so give it the nodes the reader makes.
const markdownText = (text: string): Json[] => {
  const parsed = JSON.parse(markdownToDoc(text)) as { content: Json[] }
  return (parsed.content[0]?.content as Json[] | undefined) ?? []
}
const th = cell('tableHeader')
const td = cell('tableCell')
const row = (...cells: Json[]): Json => ({ type: 'tableRow', content: cells })
const table = (...rows: Json[]): Json => ({ type: 'table', content: rows })
const callout = (kind: string, ...content: Json[]): Json => ({
  type: 'callout',
  attrs: { kind },
  content
})
const toggle = (
  level: number | null,
  open: boolean,
  summary: Json[],
  ...content: Json[]
): Json => ({
  type: 'details',
  attrs: { level, open },
  content: [
    { type: 'detailsSummary', ...(summary.length ? { content: summary } : {}) },
    { type: 'detailsContent', content }
  ]
})
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
const image = (attrs: Json): Json => ({ type: 'image', attrs })
const math = (latex: string): Json => ({ type: 'inlineMath', attrs: { latex } })
const columns = (...content: Json[]): Json => ({ type: 'columns', content })
const column = (...content: Json[]): Json => ({ type: 'column', content })
const link = (href: string, title: string | null = null): Json => ({
  type: 'link',
  attrs: { href, title }
})

/** The editor's own view of a doc: defaults filled in, marks ordered, schema checked. */
function canonical(json: string): Json {
  const node = schema.nodeFromJSON(JSON.parse(json))
  node.check()
  const out = node.toJSON() as Json
  const content = (out.content as Json[] | undefined) ?? []
  // The editor drops and re-adds the trailing empty paragraph itself.
  while (content.length > 1 && content.at(-1)!.type === 'paragraph' && !content.at(-1)!.content) {
    content.pop()
  }
  return out
}

function walk(node: Json, visit: (node: Json) => void): void {
  visit(node)
  for (const child of (node.content as Json[] | undefined) ?? []) walk(child, visit)
}

function roundTrip(json: string): Json {
  return canonical(markdownToDoc(docToMarkdown(json)))
}

const CASES: Record<string, string> = {
  'inline page link': doc(
    p(t('See '), { type: 'pageLink', attrs: { pageId: 'abc' } }, t(' for details'))
  ),
  'hard breaks': doc(
    p(t('Line one'), br, t('Line two')),
    p(t('ends'), br),
    p(br),
    p(br, br, t('x')),
    { type: 'heading', attrs: { level: 2 }, content: [t('Head'), br, t('ing')] }
  ),
  links: doc(
    p(t('docs', link('https://example.com'))),
    p(t('titled', link('https://example.com/a(b)?q=1&r=2', 'A "title"'))),
    p(t('odd', link('has space <and> brackets &amp; entity'))),
    p(t('empty', link('')))
  ),
  'every mark': doc(
    p(
      t('bold', 'bold'),
      t(' '),
      t('italic', 'italic'),
      t(' '),
      t('gone', 'strike'),
      t(' '),
      t('under', 'underline'),
      t(' '),
      t('code', 'code'),
      t(' '),
      t('red', { type: 'textColor', attrs: { color: 'oklch(0.93 0.035 12)' } }),
      t(' '),
      t('lit', { type: 'highlightColor', attrs: { color: 'oklch(0.95 0.045 90)' } })
    )
  ),
  'overlapping marks': doc(
    p(
      t('a'),
      t('b', 'bold'),
      t('c', 'bold', 'italic'),
      t('d', 'italic'),
      t(' e*f_g ', 'bold'),
      t('[x]'),
      t('`y`', 'code'),
      t('mid', 'bold', link('https://x.y')),
      t('word', link('https://x.y'))
    )
  ),
  'delimiter characters in text': doc(
    p(t('**not bold** _not italic_ ~~not struck~~ `not code` <b>not html</b> &amp; \\')),
    p(t('snake_case_name and 2*3*4 and a_b')),
    p(t('[not a link](https://x.y) and [ref]: z'))
  ),
  'nested lists': doc(
    bullets(
      item(p(t('Parent')), p(t('second paragraph')), bullets(item(p(t('Child'))))),
      item(p(t('Sibling')), numbers(3, item(p(t('three'))), item(p(t('four')))))
    ),
    numbers(5, item(p(t('five'))))
  ),
  'adjacent lists': doc(
    bullets(item(p(t('a')))),
    bullets(item(p(t('b')))),
    numbers(1, item(p(t('c')))),
    numbers(1, item(p(t('d'))))
  ),
  'empty list items': doc(
    bullets(item(p()), item(p(), p(t('x'))), item(p(t('a')), bullets(item(p()))))
  ),
  'quote with blocks': doc(
    quote(p(t('Quote')), p(), bullets(item(p(t('a'))), item(p(t('b')))), quote(p(t('inner'))), {
      type: 'codeBlock',
      attrs: { language: 'js' },
      content: [t('let x = 1')]
    }),
    p(t('after'))
  ),
  'paragraphs that look like syntax': doc(
    p(t('2026. A good year')),
    p(t('- not a list')),
    p(t('+ nor this')),
    p(t('# not a heading')),
    p(t('> not a quote')),
    p(t('---')),
    p(t('===')),
    p(t(':::paper-run{language="javascript"}')),
    p(t('```js')),
    p(t('    indented')),
    p(t('trailing  ')),
    p(t('<br>')),
    p(t('a'), br, t('---'))
  ),
  'empty paragraphs': doc(p(t('a')), p(), p(), p(t('b'))),
  'code blocks': doc(
    {
      type: 'codeBlock',
      attrs: { language: 'md' },
      content: [t('Example:\n```\ninner\n```\nafter')]
    },
    { type: 'codeBlock', attrs: { language: 'c++' }, content: [t('int x;\n\n\nint y;')] },
    { type: 'codeBlock', attrs: { language: null } },
    { type: 'codeBlock', attrs: { language: null }, content: [t('\n  leading blank\n')] },
    p(t('Tail'))
  ),
  'paper blocks': doc(
    {
      type: 'runnableCode',
      attrs: { language: 'typescript', blockId: 'guide-today' },
      content: [t('const a = 1\n:::\n\nreturn a')]
    },
    { type: 'runnableCode', attrs: { language: 'javascript', blockId: null } },
    { type: 'csvEmbed', attrs: { pageId: 'page-orders' } },
    {
      type: 'chartEmbed',
      attrs: { pageId: 'page-orders', kind: 'line', x: 'Order Date', y: 'Total "net" }' }
    },
    { type: 'scriptRun', attrs: { pageId: 'page-script' } }
  ),
  headings: doc(
    { type: 'heading', attrs: { level: 1 }, content: [t('One #')] },
    { type: 'heading', attrs: { level: 2 }, content: [t('Two', 'italic')] },
    { type: 'heading', attrs: { level: 3 }, content: [t('#3')] },
    { type: 'heading', attrs: { level: 1 } },
    { type: 'horizontalRule' }
  ),
  'to-do lists': doc(
    tasks(task(false, p(t('Write the spec'))), task(true, p(t('Ship'), br, t('it')))),
    tasks(
      task(false, p(t('Parent')), tasks(task(true, p(t('done child'))), task(false, p()))),
      task(true, p(t('[x] looks like a box')))
    ),
    bullets(item(p(t('plain')))),
    tasks(task(false, p(t('after a bullet list'))))
  ),
  tables: doc(
    table(
      row(th('Name'), th('Total', { align: 'right' }), th('Note', { align: 'center' })),
      row(td('a | b'), td('1,200', { align: 'right' }), td('', { align: 'center' })),
      row(td('`code` *em*'), td('$5', { align: 'right' }), td('x', { align: 'center' }))
    ),
    table(row(td('no'), td('header')), row(td('row'), td('two'))),
    table(
      row(th('', { colwidth: [140] }), th('Wide', { colwidth: [320] })),
      row(th('Side', { colwidth: [140] }), td('cell', { colwidth: [320] }))
    ),
    p(t('after'))
  ),
  'table cell breaks': doc(
    table(
      row(th('h')),
      row({
        type: 'tableCell',
        content: [p(t('line one'), br, t('line two'), br)]
      })
    )
  ),
  callouts: doc(
    callout('note', p(t('Plain note'))),
    callout('tip', p(t('Tip with '), t('bold', 'bold')), bullets(item(p(t('and a list'))))),
    callout('warning', p()),
    callout('danger', quote(p(t('nested quote'))), callout('note', p(t('nested callout')))),
    quote(p(t('[!NOTE] stays a quote')))
  ),
  toggles: doc(
    toggle(null, false, [t('Summary '), t('bold', 'bold')], p(t('Hidden'))),
    toggle(2, true, [t('Toggle heading')], p(t('Open body')), toggle(null, false, [], p())),
    toggle(1, false, [t('</details> in a summary')], {
      type: 'codeBlock',
      attrs: { language: 'html' },
      content: [t('<details>\n</details>')]
    }),
    bullets(item(p(t('item')), toggle(3, false, [t('in a list')], p(t('deep')))))
  ),
  images: doc(
    image({ src: PNG, alt: 'A dot', caption: 'Figure 1: "quoted"' }),
    image({ src: PNG, alt: '', width: 320, align: 'left' }),
    image({ src: PNG, alt: 'alt [with] brackets_and_more', width: 48, align: 'right' }),
    bullets(item(p(t('pic below')), image({ src: PNG }))),
    p(t('after'))
  ),
  math: doc(
    p(t('Inline '), math('E = mc^2'), t(' and '), math('\\frac{a}{b}'), t(' costs $5 and $6.')),
    { type: 'blockMath', attrs: { latex: '\\int_0^1 x^2 \\, dx\n= \\frac{1}{3}' } },
    p(t('$not math$ and \\$ and $$'))
  ),
  columns: doc(
    columns(
      column(p(t('Left')), bullets(item(p(t('one'))))),
      column({
        type: 'runnableCode',
        attrs: { language: 'javascript', blockId: 'b1' },
        content: [t('console.log(1)\n:::')]
      }),
      column(p())
    ),
    columns(column(columns(column(p(t('a'))), column(p(t('b'))))), column(p(t('c')))),
    p(t('after'))
  ),
  'contents, dates, scripts': doc(
    { type: 'tableOfContents' },
    p(
      t('Due '),
      { type: 'inlineDate', attrs: { date: '2026-12-14' } },
      t(', H'),
      t('2', 'subscript'),
      t('O, x'),
      t('2', 'superscript')
    ),
    { type: 'heading', attrs: { level: 2 }, content: [t('Then '), math('x')] }
  ),
  'unicode and whitespace': doc(
    p(t('naïve café 😀  nbsp ')),
    p(t('\ttab first')),
    p(t('é_é and _é'))
  )
}

describe('markdown transfer', () => {
  for (const [name, json] of Object.entries(CASES)) {
    it(`round-trips ${name}`, () => {
      expect(roundTrip(json)).toEqual(canonical(json))
    })
  }

  it('writes readable Markdown', () => {
    const markdown = docToMarkdown(
      doc(
        { type: 'heading', attrs: { level: 2 }, content: [t('Plan')] },
        p(t('Ship '), t('today', 'bold'), t(', see '), {
          type: 'pageLink',
          attrs: { pageId: 'p1' }
        }),
        bullets(item(p(t('One')), bullets(item(p(t('Nested'))))), item(p(t('Two')))),
        numbers(3, item(p(t('Third')))),
        quote(p(t('Quoted'))),
        { type: 'codeBlock', attrs: { language: 'ts' }, content: [t('let x = 1')] },
        {
          type: 'chartEmbed',
          attrs: { pageId: 'c1', kind: 'line', x: 'Order Date', y: 'total' }
        },
        p()
      ),
      { pageTitle: (id) => (id === 'p1' ? 'Roadmap' : undefined) }
    )
    expect(markdown).toBe(
      [
        '## Plan',
        '',
        'Ship **today**, see [Roadmap](paper://page/p1)',
        '',
        '- One',
        '  - Nested',
        '- Two',
        '',
        '3. Third',
        '',
        '> Quoted',
        '',
        '```ts',
        'let x = 1',
        '```',
        '',
        ':::paper-chart{pageId="c1" kind="line" x="Order Date" y="total"}',
        ':::',
        ''
      ].join('\n')
    )
  })

  it('keeps a `$$` line inside block math from closing it', () => {
    const back = roundTrip(doc({ type: 'blockMath', attrs: { latex: 'a\n$$\nb' } }))
    expect(back.content).toHaveLength(1)
    expect((back.content as Json[])[0]).toMatchObject({ type: 'blockMath' })
    expect(String(((back.content as Json[])[0].attrs as Json).latex)).toMatch(/^a\n\s*\$\$\nb$/)
  })

  it('writes GitHub-flavoured Markdown for rich blocks', () => {
    const markdown = docToMarkdown(
      doc(
        tasks(task(true, p(t('done'))), task(false, p(t('todo')))),
        table(row(th('A'), th('B', { align: 'right' })), row(td('1'), td('2', { align: 'right' }))),
        callout('warning', p(t('Mind the gap'))),
        toggle(null, false, [t('More')], p(t('Hidden'))),
        { type: 'codeBlock', attrs: { language: 'python' }, content: [t('print(1)')] },
        p(t('Area '), math('\\pi r^2'), t(' on '), {
          type: 'inlineDate',
          attrs: { date: '2026-01-31' }
        }),
        { type: 'blockMath', attrs: { latex: 'e^{i\\pi} + 1 = 0' } },
        image({ src: PNG, alt: 'dot', caption: 'One pixel', width: 200, align: 'left' }),
        columns(column(p(t('L'))), column(p(t('R')))),
        { type: 'tableOfContents' }
      )
    )
    expect(markdown).toBe(
      [
        '- [x] done',
        '- [ ] todo',
        '',
        '| A | B |',
        '| --- | ---: |',
        '| 1 | 2 |',
        '',
        '> [!WARNING]',
        '> Mind the gap',
        '',
        '<details>',
        '<summary>More</summary>',
        '',
        'Hidden',
        '',
        '</details>',
        '',
        '```python',
        'print(1)',
        '```',
        '',
        'Area $\\pi r^2$ on <time datetime="2026-01-31">2026-01-31</time>',
        '',
        '$$',
        'e^{i\\pi} + 1 = 0',
        '$$',
        '',
        `![dot](${PNG} "One pixel"){width=200 align=left}`,
        '',
        '::::paper-columns{}',
        ':::paper-column{}',
        'L',
        ':::',
        ':::paper-column{}',
        'R',
        ':::',
        '::::',
        '',
        ':::paper-toc{}',
        ':::',
        ''
      ].join('\n')
    )
  })

  it('reads GitHub-flavoured Markdown from elsewhere', () => {
    const back = canonical(
      markdownToDoc(
        [
          '* [ ] open',
          '* [X] closed',
          '',
          'Name | Qty',
          ':--|--:',
          'Pens | 3',
          'Ink \\| wells | 1',
          '',
          '> [!IMPORTANT]',
          '> Read this.',
          '',
          '> [!CAUTION]',
          '> Hot.',
          '',
          '<details open><summary>Click</summary>',
          '',
          '```js',
          'x()',
          '```',
          '</details>',
          '',
          '![remote](https://example.com/a.png "Remote") and $$x$$ inline',
          '',
          '- [ ] mixed',
          '- plain'
        ].join('\n')
      )
    )
    const content = back.content as Json[]
    expect(content.map((node) => node.type)).toEqual([
      'taskList',
      'table',
      'callout',
      'callout',
      'details',
      'paragraph',
      'bulletList'
    ])
    expect((content[0].content as Json[]).map((item) => (item.attrs as Json).checked)).toEqual([
      false,
      true
    ])
    const rows = content[1].content as Json[]
    expect(rows).toHaveLength(3)
    expect(JSON.stringify(rows[2])).toContain('Ink | wells')
    expect(((rows[0].content as Json[])[1].attrs as Json).align).toBe('right')
    expect(content[2].attrs).toEqual({ kind: 'note' })
    expect(content[3].attrs).toEqual({ kind: 'danger' })
    expect(content[4].attrs).toMatchObject({ open: true })
    // Remote images are never loaded: they become a link to where they live.
    expect(JSON.stringify(content[5])).not.toContain('"image"')
    expect(JSON.stringify(content[5])).toContain('https://example.com/a.png')
    expect(JSON.stringify(content[5])).toContain('inlineMath')
    expect(JSON.stringify(content[6])).toContain('[ ] mixed')
  })

  it('makes a real table from the CSV conversion', () => {
    const back = canonical(markdownToDoc('| a | b |\n| --- | --- |\n| 1 | 2 |\n'))
    expect((back.content as Json[])[0].type).toBe('table')
  })

  it('keeps prices and Paper helpers out of math', () => {
    for (const text of ['costs $5 and $10', 'use $csv("a") then $json("b")', '$ 1 $', 'a$b$']) {
      const back = canonical(markdownToDoc(text))
      const json = JSON.stringify(back)
      if (text === 'a$b$') expect(json).toContain('inlineMath')
      else expect(json, text).not.toContain('inlineMath')
    }
  })

  it('keeps a newline inside inline code as plain text', () => {
    const back = roundTrip(doc(p(t('a\nb', 'code'))))
    expect(back.content).toEqual([
      { type: 'paragraph', content: [t('a', 'code'), t('\n'), t('b', 'code')] }
    ])
  })

  it('percent-encodes line breaks in link targets', () => {
    const back = roundTrip(doc(p(t('x', link('a\nb')))))
    const [node] = (back.content as Json[])[0].content as Json[]
    expect((node.marks as Json[])[0].attrs).toMatchObject({ href: 'a%0Ab' })
  })

  it('never creates empty text nodes', () => {
    const inputs = [
      '',
      '\n\n',
      '```\n```',
      '```\n',
      ':::paper-run{language="javascript"}\n:::',
      ':::paper-run{language=javascript}\n\n:::',
      '# ',
      '#',
      '> ',
      '>',
      '- ',
      '1.',
      '<br>',
      '****',
      '``',
      '[](x)',
      '<b></b>',
      '> - \n>   ```\n>   ```'
    ]
    for (const input of inputs) {
      const json = markdownToDoc(input)
      walk(JSON.parse(json) as Json, (node) => {
        if (node.type === 'text') expect(node.text, input).not.toBe('')
      })
      expect(() => canonical(json), input).not.toThrow()
    }
  })

  it('reads exports from older versions', () => {
    const old = [
      '# Title',
      '',
      ':::paper-run{language=typescript id=guide-today}',
      'const a = 1',
      '',
      'return a',
      ':::',
      '',
      ':::paper-run{language=javascript}',
      '',
      ':::',
      '',
      ':::paper-csv{pageId=page-orders}',
      ':::',
      '',
      ':::paper-chart{pageId=page-orders kind=bar x=Order Date y=Total}',
      ':::',
      '',
      ':::paper-chart{pageId=page-orders kind=bar x= y=}',
      ':::',
      '',
      ':::paper-script{pageId=page-s}',
      ':::',
      '',
      '[page](paper://page-welcome)',
      ''
    ].join('\n')
    expect(canonical(markdownToDoc(old))).toEqual(
      canonical(
        doc(
          { type: 'heading', attrs: { level: 1 }, content: [t('Title')] },
          {
            type: 'runnableCode',
            attrs: { language: 'typescript', blockId: 'guide-today' },
            content: [t('const a = 1\n\nreturn a')]
          },
          { type: 'runnableCode', attrs: { language: 'javascript', blockId: null } },
          { type: 'csvEmbed', attrs: { pageId: 'page-orders' } },
          {
            type: 'chartEmbed',
            attrs: { pageId: 'page-orders', kind: 'bar', x: 'Order Date', y: 'Total' }
          },
          { type: 'chartEmbed', attrs: { pageId: 'page-orders', kind: 'bar', x: '', y: '' } },
          { type: 'scriptRun', attrs: { pageId: 'page-s' } },
          p({ type: 'pageLink', attrs: { pageId: 'page-welcome' } })
        )
      )
    )
  })

  it('wraps top-level page links from older docs in a paragraph', () => {
    const markdown = docToMarkdown(doc({ type: 'pageLink', attrs: { pageId: 'x' } }))
    expect(markdown).toBe('[page](paper://page/x)\n')
  })

  it('reads common Markdown from other apps', () => {
    const json = markdownToDoc(
      [
        'Title',
        '=====',
        '',
        '* a',
        '* b',
        '',
        '__strong__ and _em_ and <u>under</u>  ',
        'next line',
        '',
        '1) one',
        '2) two',
        '',
        '~~~python',
        'print(1)',
        '~~~'
      ].join('\n')
    )
    expect(canonical(json)).toEqual(
      canonical(
        doc(
          { type: 'heading', attrs: { level: 1 }, content: [t('Title')] },
          bullets(item(p(t('a'))), item(p(t('b')))),
          p(
            t('strong', 'bold'),
            t(' and '),
            t('em', 'italic'),
            t(' and '),
            t('under', 'underline'),
            br,
            t('next line')
          ),
          numbers(1, item(p(t('one'))), item(p(t('two')))),
          { type: 'codeBlock', attrs: { language: 'python' }, content: [t('print(1)')] }
        )
      )
    )
  })

  it('round-trips random docs', () => {
    // mulberry32; a plain LCG's low bits repeat too soon to reach nested lists.
    let seed = 7
    const random = (n: number): number => {
      seed = (seed + 0x6d2b79f5) | 0
      let x = Math.imul(seed ^ (seed >>> 15), 1 | seed)
      x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x
      return Math.floor((((x ^ (x >>> 14)) >>> 0) / 4294967296) * n)
    }
    const pick = <T>(list: T[]): T => list[random(list.length)]
    const pieces = [
      'a',
      'Z',
      '9',
      ' ',
      ' ',
      '*',
      '_',
      '~',
      '`',
      '[',
      ']',
      '(',
      ')',
      '\\',
      '<',
      '>',
      '&',
      '#',
      '-',
      '+',
      '=',
      ':',
      '!',
      '.',
      '"',
      '\t',
      'é',
      '😀',
      '\n',
      '\r',
      '&amp;',
      '<br>',
      '1.',
      '- ',
      '> ',
      '```',
      ':::',
      '_ _ _',
      '    ',
      ' ',
      '<span>',
      '</u>',
      '**',
      '__',
      '~~',
      '&#x41;',
      '[a]: b',
      '<https://z>',
      'é_',
      '*a*'
    ]
    const text = (): string => Array.from({ length: 1 + random(6) }, () => pick(pieces)).join('')
    const marks = (): Json[] => {
      if (random(6) === 0) return [{ type: 'code' }]
      const out: Json[] = []
      if (random(4) === 0) {
        out.push(
          link(
            pick(['https://a.b/c', 'x y', 'a(b)', '', 'a&amp;b', 'p\\q']),
            pick([null, 'T "q"', 'a&amp;\nb'])
          )
        )
      }
      for (const type of ['bold', 'italic', 'strike', 'underline']) {
        if (random(4) === 0) out.push({ type })
      }
      for (const type of ['textColor', 'highlightColor']) {
        if (random(6) === 0)
          out.push({ type, attrs: { color: pick(['red', 'oklch(0.93 0.035 12)']) } })
      }
      return out
    }
    const inline = (): Json[] =>
      Array.from({ length: random(6) }, () => {
        const kind = random(10)
        if (kind === 0) return br
        if (kind === 1) {
          const kept = marks().filter((mark) => mark.type !== 'code')
          return {
            type: 'pageLink',
            attrs: { pageId: pick(['abc', 'with space', '']) },
            marks: kept
          }
        }
        const chosen = marks()
        const code = chosen[0]?.type === 'code'
        return t(code ? text().replace(/[\r\n]/g, '') || 'c' : text(), ...chosen)
      })
    const blocks = (depth: number, min: number): Json[] =>
      Array.from({ length: min + random(3) }, () => block(depth))
    const block = (depth: number): Json => {
      switch (random(depth > 2 ? 4 : 12)) {
        case 0:
        case 1:
          return p(...inline())
        case 2:
          return { type: 'heading', attrs: { level: 1 + random(3) }, content: inline() }
        case 3:
          return {
            type: 'codeBlock',
            attrs: { language: pick([null, 'js', 'c++', 'a&amp;b']) },
            content: random(4)
              ? [t(pick(['x', '```', 'a\n\n  b', '\n', ' ', '````\n`', ':::']))]
              : []
          }
        case 4:
          return quote(...blocks(depth + 1, 1))
        case 5:
          return bullets(
            ...Array.from({ length: 1 + random(3) }, () =>
              item(p(...inline()), ...(random(3) ? [] : blocks(depth + 1, 0)))
            )
          )
        case 6:
          return numbers(
            pick([0, 1, 1, 3, 10]),
            ...Array.from({ length: 1 + random(3) }, () =>
              item(p(...inline()), ...(random(3) ? [] : blocks(depth + 1, 0)))
            )
          )
        case 7:
          return { type: 'horizontalRule' }
        case 8:
          return {
            type: 'runnableCode',
            attrs: { language: pick(['javascript', 'typescript']), blockId: pick([null, 'b1']) },
            content: random(3) ? [t(pick(['x', ':::', 'a\n:::\nb', '\n']))] : []
          }
        case 9:
          return { type: 'csvEmbed', attrs: { pageId: pick(['p1', 'a "b" }']) } }
        case 10:
          return {
            type: 'chartEmbed',
            attrs: {
              pageId: 'c',
              kind: pick(['bar', 'line']),
              x: pick(['Order Date', 'a=b', '']),
              y: 'y'
            }
          }
        default:
          return { type: 'scriptRun', attrs: { pageId: 's' } }
      }
    }
    const withoutBreakMarks = (json: Json): Json => {
      walk(json, (node) => {
        if (node.type === 'hardBreak') delete node.marks
      })
      return json
    }
    for (let round = 0; round < 1500; round += 1) {
      const json = doc(...blocks(0, 1))
      let expected: Json
      try {
        expected = withoutBreakMarks(canonical(json))
      } catch {
        continue
      }
      const markdown = docToMarkdown(json)
      expect(withoutBreakMarks(canonical(markdownToDoc(markdown))), markdown).toEqual(expected)
    }
  })

  it('stays fast on hostile input', () => {
    const n = 20000
    const inputs = [
      '[a]('.repeat(n),
      '[a](b ('.repeat(n),
      '`a'.repeat(n),
      '<u>a'.repeat(n) + '</s>'.repeat(n),
      'a' + ' '.repeat(n) + 'x\nb',
      '# a' + ' '.repeat(n) + 'x',
      '*a _b '.repeat(n),
      '>'.repeat(n) + ' a',
      Array.from({ length: 500 }, (_, k) => '  '.repeat(k) + '- a').join('\n'),
      '<span style="'.repeat(n),
      '\\'.repeat(n) + 'x'
    ]
    for (const input of inputs) {
      const started = performance.now()
      markdownToDoc(input)
      expect(performance.now() - started, input.slice(0, 20)).toBeLessThan(1000)
    }
    const big = doc(
      ...Array.from({ length: 20000 }, (_, k) =>
        p(t(`para ${k} `, 'bold'), t('x*y_z[]'), { type: 'pageLink', attrs: { pageId: `p${k}` } })
      )
    )
    const started = performance.now()
    markdownToDoc(docToMarkdown(big))
    expect(performance.now() - started).toBeLessThan(2000)
  })
})
