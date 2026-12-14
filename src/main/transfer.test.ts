import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { openTestApp } from './test-support/harness'

const app = await openTestApp()
after(() => app.close())
const { procedures: p, prisma } = app
const { pickNext } = app.electron

const doc = (...content: unknown[]): string => JSON.stringify({ type: 'doc', content })
const link = (pageId: string): unknown => ({
  type: 'paragraph',
  content: [
    { type: 'text', text: 'see ' },
    { type: 'pageLink', attrs: { pageId } }
  ]
})
const linkedIds = (content: string): string[] =>
  [...content.matchAll(/"pageId":"([^"]+)"/g)].map((match) => match[1])

async function exportFolder(spaceId: string): Promise<{ out: string; root: string }> {
  const out = mkdtempSync(join(app.dir, 'export-'))
  pickNext(out)
  const root = await p.spaces.exportToFolder({ id: spaceId })
  assert.ok(root)
  return { out, root }
}

async function importFolder(root: string): Promise<string> {
  pickNext(root)
  const space = await p.spaces.importFromFolder()
  assert.ok(space)
  return space.id
}

test('C5 and C6: export skips the trash and import keeps titles, names, and order', async () => {
  const space = await p.spaces.create({ name: 'Exp' })
  const trashed = await p.pages.create({ spaceId: space.id, type: 'markdown', title: 'Notes' })
  await p.pages.delete({ id: trashed.id })
  const notes = await p.pages.create({ spaceId: space.id, type: 'markdown', title: 'Notes' })
  const sales = await p.pages.create({ spaceId: space.id, type: 'csv', title: 'sales: 2026' })
  const readme = await p.pages.create({
    spaceId: space.id,
    type: 'markdown',
    title: 'README.md draft'
  })
  const folder = await p.folders.create({ spaceId: space.id, name: 'Q1: plans' })
  const inner = await p.pages.create({
    spaceId: space.id,
    folderId: folder.id,
    type: 'markdown',
    title: 'inner',
    content: doc({ type: 'csvEmbed', attrs: { pageId: sales.id } })
  })
  await p.pages.update({ id: inner.id, description: doc(link(notes.id)) })
  await p.pages.move({ id: readme.id, folderId: null, beforeId: notes.id })
  await prisma.folder.update({ where: { id: folder.id }, data: { sortOrder: 7 } })

  const { root } = await exportFolder(space.id)
  assert.deepEqual(readdirSync(root).sort(), [
    'Notes.md',
    'Q1- plans',
    'README.md draft.md',
    'paper.json',
    'sales- 2026.csv'
  ])

  const imported = await importFolder(root)
  const tree = await p.spaces.getTree({ id: imported })
  assert.equal(tree.trashedPages.length, 0)
  assert.deepEqual(
    tree.pages.map((page) => page.title),
    ['README.md draft', 'Notes', 'sales: 2026']
  )
  assert.deepEqual(
    tree.folders.map((item) => [item.name, item.sortOrder]),
    [['Q1: plans', 7]]
  )
  const rows = await prisma.page.findMany({ where: { spaceId: imported } })
  const byTitle = new Map(rows.map((row) => [row.title, row]))
  const copy = byTitle.get('inner')!
  assert.deepEqual(linkedIds(copy.content), [byTitle.get('sales: 2026')!.id])
  assert.deepEqual(linkedIds(copy.description), [byTitle.get('Notes')!.id])
})

test('C6: an export without titles falls back to the whole file name', async () => {
  const dir = mkdtempSync(join(app.dir, 'old-export-'))
  writeFileSync(join(dir, 'README.md draft.md'), 'hello\n')
  writeFileSync(
    join(dir, 'paper.json'),
    JSON.stringify({
      version: 1,
      space: { name: 'Old' },
      pages: [{ id: 'p1', path: 'README.md draft.md', type: 'markdown' }]
    })
  )
  const imported = await importFolder(dir)
  const [page] = await prisma.page.findMany({ where: { spaceId: imported } })
  assert.equal(page.title, 'README.md draft')
})

test('C7: a backup keeps links across spaces and remaps descriptions and versions', async () => {
  const a = await p.spaces.create({ name: 'LinkA' })
  const b = await p.spaces.create({ name: 'LinkB' })
  const target = await p.pages.create({ spaceId: b.id, type: 'csv', title: 'target' })
  const source = await p.pages.create({
    spaceId: a.id,
    type: 'markdown',
    title: 'source',
    content: doc(link(target.id))
  })
  await p.pages.update({ id: source.id, description: doc(link(target.id)) })
  await p.pages.update({ id: source.id, content: doc(link(target.id), link(source.id)) })
  assert.ok((await prisma.pageVersion.count({ where: { pageId: source.id } })) > 0)

  const out = mkdtempSync(join(app.dir, 'backup-'))
  pickNext(out)
  const file = await p.spaces.exportBackup()
  const before = new Set((await prisma.space.findMany()).map((space) => space.id))
  pickNext(file!)
  assert.ok((await p.spaces.importBackup())! >= 2)
  const restored = (await prisma.space.findMany()).filter((space) => !before.has(space.id))
  const newA = restored.find((space) => space.name === 'LinkA')!
  const newB = restored.find((space) => space.name === 'LinkB')!
  const newSource = await prisma.page.findFirstOrThrow({
    where: { spaceId: newA.id, title: 'source' }
  })
  const newTarget = await prisma.page.findFirstOrThrow({
    where: { spaceId: newB.id, title: 'target' }
  })
  assert.deepEqual(linkedIds(newSource.content), [newTarget.id, newSource.id])
  assert.deepEqual(linkedIds(newSource.description), [newTarget.id])
  const versions = await prisma.pageVersion.findMany({ where: { pageId: newSource.id } })
  assert.ok(versions.length > 0)
  for (const version of versions) {
    assert.ok(!version.content.includes(target.id) && !version.content.includes(source.id))
  }
})

test('C13: a backup that repeats a page id is refused', async () => {
  const page = (title: string): Record<string, unknown> => ({
    id: 'x',
    folderId: null,
    title,
    type: 'markdown',
    content: doc(),
    sortOrder: 0
  })
  const file = join(app.dir, 'dup.json')
  writeFileSync(
    file,
    JSON.stringify({ version: 1, spaces: [{ name: 'DupIds', pages: [page('a'), page('b')] }] })
  )
  pickNext(file)
  await assert.rejects(p.spaces.importBackup(), /page id "x" appears twice/)
  assert.equal(await prisma.space.count({ where: { name: 'DupIds' } }), 0)
})

test('C9: names made of dots stay inside the export folder', async () => {
  const space = await p.spaces.create({ name: '..' })
  const folder = await p.folders.create({ spaceId: space.id, name: '..' })
  await p.pages.create({ spaceId: space.id, folderId: folder.id, type: 'markdown', title: '..' })
  const { out, root } = await exportFolder(space.id)
  assert.equal(root, join(out, '_'))
  assert.deepEqual(readdirSync(out), ['_'])
  assert.ok(existsSync(join(root, '_', '_.md')))
  const imported = await importFolder(root)
  const tree = await p.spaces.getTree({ id: imported })
  assert.equal(tree.folders[0].name, '..')
  assert.equal(tree.folders[0].pages[0].title, '..')
})

test('C10 and A7: an export with a missing or huge file imports nothing', async () => {
  const space = await p.spaces.create({ name: 'Partial' })
  await p.pages.create({ spaceId: space.id, type: 'markdown', title: 'kept' })
  await p.pages.create({ spaceId: space.id, type: 'csv', title: 'gone' })
  const { root } = await exportFolder(space.id)
  rmSync(join(root, 'gone.csv'))
  const count = await prisma.space.count()
  pickNext(root)
  await assert.rejects(
    p.spaces.importFromFolder(),
    /"gone.csv" is missing from this export, so nothing was imported/
  )
  writeFileSync(join(root, 'gone.csv'), Buffer.alloc(26 * 1024 * 1024, 'a'))
  pickNext(root)
  await assert.rejects(p.spaces.importFromFolder(), /"gone.csv" is too large/)
  assert.equal(await prisma.space.count(), count)

  const manifest = JSON.parse(readFileSync(join(root, 'paper.json'), 'utf8'))
  assert.deepEqual(
    manifest.pages.map((page: { title: string }) => page.title),
    ['kept', 'gone']
  )
})
