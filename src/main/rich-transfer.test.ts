import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { docToMarkdown, markdownToDoc } from '../shared/markdown-transfer'
import { openTestApp } from './test-support/harness'

const app = await openTestApp()
after(() => app.close())
const { procedures: p, prisma } = app
const { pickNext } = app.electron

const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

function richMarkdown(linkedId: string): string {
  return [
    '# Plan',
    '',
    ':::paper-toc{}',
    ':::',
    '',
    `- [ ] Draft, see [Linked](paper://page/${linkedId})`,
    '- [x] Done',
    '  - [ ] nested',
    '',
    '| Region | Total |',
    '| :--- | ---: |',
    '| North | $5 |',
    '',
    '> [!TIP]',
    '> Inline $E = mc^2$ on <time datetime="2026-12-14">2026-12-14</time>.',
    '',
    '<details data-level="2" open>',
    '<summary>Toggle heading</summary>',
    '',
    '```python',
    'print("hi")',
    '```',
    '',
    '</details>',
    '',
    `![A dot](${PNG} "Caption"){width=200 align=left}`,
    '',
    '::::paper-columns{}',
    ':::paper-column{}',
    'Left',
    ':::',
    ':::paper-column{}',
    '$$',
    'x^2',
    '$$',
    ':::',
    '::::',
    ''
  ].join('\n')
}

test('a space with rich blocks exports to Markdown and imports back the same', async () => {
  const space = await p.spaces.create({ name: 'Rich' })
  const linked = await p.pages.create({ spaceId: space.id, type: 'markdown', title: 'Linked' })
  const content = markdownToDoc(richMarkdown(linked.id))
  const rich = await p.pages.create({ spaceId: space.id, type: 'markdown', title: 'Rich', content })

  const out = mkdtempSync(join(app.dir, 'rich-export-'))
  pickNext(out)
  const root = await p.spaces.exportToFolder({ id: space.id })
  assert.ok(root)
  const file = readFileSync(join(root, 'Rich.md'), 'utf8')
  assert.match(file, /^- \[ \] Draft, see \[Linked\]\(paper:\/\/page\//m)
  assert.match(file, /^\| :--- \| ---: \|$/m)
  assert.match(file, /^> \[!TIP\]$/m)
  assert.match(file, /^<details data-level="2" open>$/m)
  assert.ok(file.includes(`![A dot](${PNG} "Caption"){width=200 align=left}`))

  pickNext(root)
  const imported = await p.spaces.importFromFolder()
  assert.ok(imported)
  const pages = await prisma.page.findMany({ where: { spaceId: imported.id } })
  const back = pages.find((page) => page.title === 'Rich')
  const backLinked = pages.find((page) => page.title === 'Linked')
  assert.ok(back && backLinked)
  assert.notEqual(back.id, rich.id)
  // Same doc, with the page link pointing at the imported copy.
  assert.equal(back.content, content.replaceAll(linked.id, backLinked.id))
  assert.equal(markdownToDoc(docToMarkdown(back.content)), back.content)
})

test('duplicating a page keeps its images and its sub-page link', async () => {
  const space = await p.spaces.create({ name: 'Dup' })
  const child = await p.pages.create({ spaceId: space.id, type: 'markdown', title: 'Child' })
  const content = markdownToDoc(
    `[Child](paper://page/${child.id})\n\n![x](${PNG})\n\n![y](${PNG})\n`
  )
  const page = await p.pages.create({
    spaceId: space.id,
    type: 'markdown',
    title: 'Parent',
    content
  })
  const copy = await p.pages.duplicate({ id: page.id })
  const stored = await prisma.page.findUniqueOrThrow({ where: { id: copy.id } })
  assert.equal(stored.content, content)
  assert.equal(
    JSON.parse(stored.content).content.filter((n: { type: string }) => n.type === 'image').length,
    2
  )
})
