import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { after, test } from 'node:test'
import { openTestApp } from './test-support/harness'

const app = await openTestApp()
after(() => app.close())
const { procedures: p } = app
const { pickNext, saveNext, lastSaveOptions } = app.electron
const { exportFileName, exportPageTo, readImportFiles } = await import('./page-files')

const doc = (...content: unknown[]): string => JSON.stringify({ type: 'doc', content })
const out = mkdtempSync(join(app.dir, 'out-'))

async function save(
  id: string,
  name: string,
  format?: 'json' | 'json-min' | 'csv' | 'text'
): Promise<string> {
  const file = join(out, name)
  saveNext(file)
  const written = await p.app.exportPage(format ? { id, format } : { id })
  assert.equal(written, file)
  return readFileSync(file, 'utf8')
}

test('export file names are safe and carry one extension', () => {
  assert.equal(exportFileName('orders', '.csv'), 'orders.csv')
  assert.equal(exportFileName('orders.csv', '.csv'), 'orders.csv')
  assert.equal(exportFileName('orders.csv', '.json'), 'orders.json')
  assert.equal(exportFileName('sales: 2026 / Q1', '.md'), 'sales- 2026 - Q1.md')
  assert.equal(exportFileName('  ', '.md'), 'Untitled.md')
  assert.equal(exportFileName('..', '.js'), '_.js')
  assert.equal(exportFileName('con', '.ts'), '_con.ts')
})

test('a Markdown page exports as Markdown, with linked pages by title', async () => {
  const space = await p.spaces.create({ name: 'Export' })
  const orders = await p.pages.create({
    spaceId: space.id,
    type: 'csv',
    title: 'orders: 2026',
    content: 'id,total\n1,9.5\n'
  })
  const note = await p.pages.create({
    spaceId: space.id,
    type: 'markdown',
    title: 'Plan',
    content: doc(
      { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Plan' }] },
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'See ' },
          { type: 'pageLink', attrs: { pageId: orders.id } }
        ]
      }
    )
  })

  const text = await save(note.id, 'plan.md')
  assert.match(text, /^# Plan\n/)
  assert.match(text, /\[orders: 2026\]\(paper:\/\/page\//)
  assert.doesNotMatch(text, /"type"/)
  assert.equal(basename(lastSaveOptions()?.defaultPath ?? ''), 'Plan.md')

  assert.equal(await save(note.id, 'plan.txt', 'text'), 'Plan\n\nSee orders: 2026\n')
})

test('a table exports as stored, or as JSON; the dialog starts at a safe name', async () => {
  const space = await p.spaces.create({ name: 'Export tables' })
  const orders = await p.pages.create({
    spaceId: space.id,
    type: 'csv',
    title: 'orders: 2026',
    content: 'id,total\n1,9.5\n'
  })
  assert.equal(await save(orders.id, 'orders.csv'), 'id,total\n1,9.5\n')
  assert.equal(basename(lastSaveOptions()?.defaultPath ?? ''), 'orders- 2026.csv')

  assert.deepEqual(JSON.parse(await save(orders.id, 'orders.json', 'json')), [
    { id: 1, total: 9.5 }
  ])
  assert.equal(basename(lastSaveOptions()?.defaultPath ?? ''), 'orders- 2026.json')
})

test('JSON exports as stored, minified, or as a table', async () => {
  const space = await p.spaces.create({ name: 'Export json' })
  const stored = '{ "id": 12345678901234567890,\n  "tags": ["a"] }\n'
  const data = await p.pages.create({
    spaceId: space.id,
    type: 'json',
    title: 'data.json',
    content: stored
  })
  assert.equal(await save(data.id, 'data.json'), stored)
  assert.equal(basename(lastSaveOptions()?.defaultPath ?? ''), 'data.json')
  assert.equal(
    await save(data.id, 'data.min.json', 'json-min'),
    '{"id":12345678901234567890,"tags":["a"]}\n'
  )
  assert.equal(
    await save(data.id, 'data.csv', 'csv'),
    'key,value\nid,12345678901234567000\ntags,"[""a""]"\n'
  )
})

test('scripts export as their source', async () => {
  const space = await p.spaces.create({ name: 'Export scripts' })
  const js = await p.pages.create({
    spaceId: space.id,
    type: 'javascript',
    title: 'job',
    content: 'console.log(1)\n'
  })
  const ts = await p.pages.create({
    spaceId: space.id,
    type: 'typescript',
    title: 'typed',
    content: 'const a: number = 1\n'
  })
  assert.equal(await save(js.id, 'job.js'), 'console.log(1)\n')
  assert.equal(basename(lastSaveOptions()?.defaultPath ?? ''), 'job.js')
  assert.equal(await save(ts.id, 'typed.ts'), 'const a: number = 1\n')
  assert.equal(basename(lastSaveOptions()?.defaultPath ?? ''), 'typed.ts')
})

test('cancelling writes nothing, and a page that cannot be written says why first', async () => {
  const space = await p.spaces.create({ name: 'Export refusals' })
  const broken = await p.pages.create({
    spaceId: space.id,
    type: 'json',
    title: 'broken',
    content: '{"a":'
  })
  assert.equal(await p.app.exportPage({ id: broken.id }), null)

  // Its own format still exports: the stored text, valid or not.
  assert.equal(await save(broken.id, 'broken.json'), '{"a":')

  const unused = join(out, 'never.json')
  saveNext(unused)
  await assert.rejects(
    p.app.exportPage({ id: broken.id, format: 'json-min' }),
    /This page is not valid JSON/
  )
  assert.equal(existsSync(unused), false)
  // The refusal came before the dialog, so the queued path is still there for the next export.
  assert.equal(await p.app.exportPage({ id: broken.id }), unused)

  await assert.rejects(
    p.app.exportPage({ id: broken.id, format: 'markdown' }),
    /cannot be exported as markdown/
  )
  await assert.rejects(p.app.exportPage({ id: 'missing' }))
  await assert.rejects(p.app.exportPage({ id: broken.id, format: 'pdf' } as never), /Invalid/)
})

test('trashed pages and the Guide sample tables export too', async () => {
  const space = await p.spaces.create({ name: 'Export others' })
  const gone = await p.pages.create({
    spaceId: space.id,
    type: 'csv',
    title: 'gone',
    content: 'a\n1\n'
  })
  await p.pages.delete({ id: gone.id })
  assert.equal(await exportPageTo(gone.id, join(out, 'gone.csv')), join(out, 'gone.csv'))
  assert.equal(readFileSync(join(out, 'gone.csv'), 'utf8'), 'a\n1\n')

  assert.match(await save('paper:guide:orders', 'guide-orders.csv'), /^order_id,date,customer/)
})

test('picking files reads the ones it can and says why it skipped the rest', async () => {
  const dir = mkdtempSync(join(app.dir, 'in-'))
  const file = (name: string, content: string | Buffer): string => {
    const path = join(dir, name)
    writeFileSync(path, content)
    return path
  }
  mkdirSync(join(dir, 'folder.csv'))

  assert.equal(await p.app.pickFiles(), null)

  pickNext(
    file('orders.csv', 'a,b\n1,2\n'),
    file('notes.md', '# Notes\n'),
    file('photo.png', 'png'),
    file('huge.csv', Buffer.alloc(26 * 1024 * 1024, 'a')),
    join(dir, 'missing.json'),
    join(dir, 'folder.csv'),
    file('job.ts', 'const a: number = 1\n')
  )
  const picked = await p.app.pickFiles()
  assert.ok(picked)
  assert.deepEqual(picked.files, [
    { name: 'orders.csv', content: 'a,b\n1,2\n' },
    { name: 'notes.md', content: '# Notes\n' },
    { name: 'job.ts', content: 'const a: number = 1\n' }
  ])
  assert.deepEqual(
    picked.skipped.map((item) => item.name),
    ['photo.png', 'huge.csv', 'missing.json', 'folder.csv']
  )
  assert.equal(picked.skipped[0].reason, 'Paper does not import .png files.')
  assert.equal(picked.skipped[1].reason, 'Too large (26 MB). Paper opens files up to 25 MB.')
  assert.equal(picked.skipped[2].reason, 'The file is no longer there.')
  assert.equal(picked.skipped[3].reason, 'Not a file.')

  assert.deepEqual(await readImportFiles([]), { files: [], skipped: [] })
})
