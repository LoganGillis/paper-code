import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, test } from 'node:test'
import type { RunResult } from '../shared/api'
import type { RunContext } from './sandbox/protocol'
import { openTestApp } from './test-support/harness'

const app = await openTestApp()
after(() => app.close())
const { procedures: p, prisma } = app
const { pickNext } = app.electron
const { purgeExpiredTrash, scrubRunHistory } = await import('./maintenance')

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))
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
const sealedBroken = `enc:${Buffer.from('garbage').toString('base64')}`

async function visibleIn(spaceIds: string[], pageId: string): Promise<boolean> {
  const trees = await Promise.all(spaceIds.map((id) => p.spaces.getTree({ id })))
  return JSON.stringify(trees).includes(pageId)
}

test('C1: a page or folder cannot be filed under another space', async () => {
  const a = await p.spaces.create({ name: 'C1 A' })
  const b = await p.spaces.create({ name: 'C1 B' })
  const inB = await p.folders.create({ spaceId: b.id, name: 'In B' })
  const page = await p.pages.create({ spaceId: a.id, type: 'markdown', title: 'precious' })

  await assert.rejects(
    p.pages.move({ id: page.id, folderId: inB.id }),
    /A page can only go into a folder in the same space/
  )
  assert.equal((await prisma.page.findUniqueOrThrow({ where: { id: page.id } })).folderId, null)
  assert.ok(await visibleIn([a.id], page.id))

  await assert.rejects(
    p.pages.create({ spaceId: a.id, folderId: inB.id, type: 'markdown', title: 'ghost' }),
    /same space/
  )
  await assert.rejects(
    p.folders.create({ spaceId: a.id, parentId: inB.id, name: 'Child' }),
    /A folder can only go into a folder in the same space/
  )
  assert.equal(await prisma.page.count({ where: { title: 'ghost' } }), 0)
  assert.equal(await prisma.folder.count({ where: { name: 'Child' } }), 0)

  await p.spaces.delete({ id: b.id })
  assert.ok(await prisma.page.findUnique({ where: { id: page.id } }))

  const inA = await p.folders.create({ spaceId: a.id, name: 'In A' })
  await p.pages.move({ id: page.id, folderId: inA.id })
  const child = await p.folders.create({ spaceId: a.id, parentId: inA.id, name: 'Child A' })
  assert.equal(child.parentId, inA.id)
})

test('C2: autosaves survive a refused folder move and a failed backup import', async () => {
  const space = await p.spaces.create({ name: 'C2' })
  const page = await p.pages.create({
    spaceId: space.id,
    type: 'javascript',
    title: 'work',
    content: 'v1'
  })
  const from = await p.folders.create({ spaceId: space.id, name: 'F' })
  const to = await p.folders.create({ spaceId: space.id, name: 'G' })
  const locked = await p.pages.create({
    spaceId: space.id,
    folderId: from.id,
    type: 'markdown',
    title: 'L'
  })
  await p.pages.update({ id: locked.id, locked: true })

  // Autosave runs in its own transaction; a rename is a single plain write.
  let lost = 0
  for (let i = 0; i < 100; i += 1) {
    const move = p.folders.move({ id: from.id, parentId: to.id }).catch(() => null)
    await Promise.all([
      p.pages.update({ id: page.id, content: `edit ${i}` }),
      p.spaces.update({ id: space.id, name: `C2 ${i}` })
    ])
    await move
    const now = await prisma.page.findUniqueOrThrow({ where: { id: page.id } })
    const named = await prisma.space.findUniqueOrThrow({ where: { id: space.id } })
    if (now.content !== `edit ${i}` || named.name !== `C2 ${i}`) lost += 1
  }
  assert.equal(lost, 0)

  // The last page of this backup fails to insert, so the whole import rolls back.
  await prisma.$executeRawUnsafe(
    `CREATE TRIGGER "test_fail_import" BEFORE INSERT ON "Page" WHEN NEW."title" = 'boom'
     BEGIN SELECT RAISE(ABORT, 'boom'); END`
  )
  const row = (i: number, title = `t${i}`): Record<string, unknown> => ({
    id: `p${i}`,
    folderId: null,
    title,
    type: 'markdown',
    content: doc(),
    sortOrder: 0
  })
  const pages = Array.from({ length: 400 }, (_, i) => row(i))
  pages.push(row(400, 'boom'))
  const file = join(app.dir, 'bad-backup.json')
  writeFileSync(file, JSON.stringify({ version: 1, spaces: [{ name: 'Imported', pages }] }))
  pickNext(file)
  const importing = p.spaces.importBackup().then(
    () => 'imported',
    () => 'failed'
  )
  await sleep(5)
  await Promise.all([
    p.pages.update({ id: page.id, content: 'saved during import' }),
    p.spaces.update({ id: space.id, name: 'renamed during import' })
  ])
  assert.equal(await importing, 'failed')
  assert.equal(await prisma.space.count({ where: { name: 'Imported' } }), 0)
  await prisma.$executeRawUnsafe('DROP TRIGGER "test_fail_import"')
  const now = await prisma.page.findUniqueOrThrow({ where: { id: page.id } })
  assert.equal(now.content, 'saved during import')
  const named = await prisma.space.findUniqueOrThrow({ where: { id: space.id } })
  assert.equal(named.name, 'renamed during import')
  assert.equal(await prisma.space.count({ where: { name: 'Imported' } }), 0)
})

test('C3: typing makes one version per pause, ⌘S adds one, and history is thinned', async () => {
  const space = await p.spaces.create({ name: 'C3' })
  const page = await p.pages.create({ spaceId: space.id, type: 'markdown', title: 'Doc' })
  let text = ''
  for (let i = 0; i < 120; i += 1) {
    text += 'w '
    await p.pages.update({
      id: page.id,
      content: doc({ type: 'paragraph', content: [{ type: 'text', text }] })
    })
  }
  assert.equal(await prisma.pageVersion.count({ where: { pageId: page.id } }), 1)

  const saved = await p.pages.snapshot({ id: page.id })
  assert.equal(await prisma.pageVersion.count({ where: { pageId: page.id } }), 2)
  const again = await p.pages.snapshot({ id: page.id })
  assert.equal(again.id, saved.id, 'saving the same text twice adds nothing')

  const minute = 60 * 1000
  const now = Date.now()
  for (let i = 1; i <= 600; i += 1) {
    await prisma.pageVersion.create({
      data: {
        pageId: page.id,
        title: 'Doc',
        content: `old ${i}`,
        createdAt: new Date(now - i * 20 * minute)
      }
    })
  }
  await p.pages.update({ id: page.id, content: doc() })
  await p.pages.snapshot({ id: page.id })
  const left = await prisma.pageVersion.findMany({
    where: { pageId: page.id },
    orderBy: { createdAt: 'desc' }
  })
  // 200 newest, then about one an hour for the rest of the week and one a day before that.
  assert.ok(left.length > 300 && left.length <= 200 + 7 * 24 + 3, `kept ${left.length}`)
  assert.equal(left[0].content, doc())
  const listed = await p.pages.listVersions({ id: page.id })
  assert.equal(listed.length, 120)
  assert.equal(listed[0].size, doc().length)
  assert.ok(!('content' in listed[0]), 'the list carries no content')
  assert.equal((await p.pages.getVersion({ id: page.id, versionId: listed[0].id })).content, doc())
  assert.ok(Date.now() - Date.parse(listed.at(-1)!.createdAt) > 3 * 24 * 60 * minute)
})

test('C4: duplicating a space or folder copies live pages only, unlocked, and relinks them', async () => {
  const space = await p.spaces.create({ name: 'C4' })
  const folder = await p.folders.create({ spaceId: space.id, name: 'F' })
  const outside = await p.pages.create({ spaceId: space.id, type: 'csv', title: 'outside' })
  const target = await p.pages.create({
    spaceId: space.id,
    folderId: folder.id,
    type: 'csv',
    title: 'target'
  })
  const source = await p.pages.create({
    spaceId: space.id,
    folderId: folder.id,
    type: 'markdown',
    title: 'source',
    content: doc(link(target.id), link(outside.id), {
      type: 'csvEmbed',
      attrs: { pageId: target.id }
    })
  })
  await p.pages.update({ id: source.id, description: doc(link(target.id)) })
  const trashed = await p.pages.create({
    spaceId: space.id,
    folderId: folder.id,
    type: 'markdown',
    title: 'trashed'
  })
  await p.pages.delete({ id: trashed.id })
  const archived = await p.pages.create({
    spaceId: space.id,
    folderId: folder.id,
    type: 'markdown',
    title: 'archived'
  })
  await p.pages.update({ id: archived.id, archived: true, spellcheck: false })
  await p.pages.update({ id: target.id, locked: true })

  const copy = await p.spaces.duplicate({ id: space.id })
  const tree = await p.spaces.getTree({ id: copy.id })
  const copied = await prisma.page.findMany({ where: { spaceId: copy.id } })
  assert.deepEqual(copied.map((page) => page.title).sort(), [
    'archived',
    'outside',
    'source',
    'target'
  ])
  assert.equal(tree.trashedPages.length, 0)
  assert.deepEqual(
    tree.archivedPages.map((page) => [page.title, page.spellcheck]),
    [['archived', false]]
  )
  assert.ok(copied.every((page) => !page.locked))
  const byTitle = new Map(copied.map((page) => [page.title, page]))
  const copiedSource = byTitle.get('source')!
  const copiedTarget = byTitle.get('target')!
  const copiedOutside = byTitle.get('outside')!
  assert.deepEqual(linkedIds(copiedSource.content), [
    copiedTarget.id,
    copiedOutside.id,
    copiedTarget.id
  ])
  assert.deepEqual(linkedIds(copiedSource.description), [copiedTarget.id])

  const folderCopy = await p.folders.duplicate({ id: folder.id })
  const inCopy = await prisma.page.findMany({ where: { folderId: folderCopy.id } })
  assert.deepEqual(inCopy.map((page) => page.title).sort(), ['archived', 'source', 'target'])
  const folderSource = inCopy.find((page) => page.title === 'source')!
  const folderTarget = inCopy.find((page) => page.title === 'target')!
  // Links inside the folder follow the copies; the page outside it is still the original.
  assert.deepEqual(linkedIds(folderSource.content), [folderTarget.id, outside.id, folderTarget.id])
  assert.ok(inCopy.every((page) => !page.locked))
})

test('C8 and B9: run history keeps 50 runs, and a script runs once at a time', async () => {
  const space = await p.spaces.create({ name: 'C8' })
  const script = await p.pages.create({
    spaceId: space.id,
    type: 'javascript',
    title: 'job',
    content: 'console.log(1)'
  })
  app.runPool.setRunner(async () => ({ logs: [{ level: 'log', message: '1' }] }))
  const input = {
    language: 'javascript' as const,
    source: 'console.log(1)',
    spaceId: space.id,
    pageId: script.id
  }
  for (let i = 0; i < 60; i += 1) await p.run.execute(input)
  assert.equal(await prisma.runRecord.count({ where: { pageId: script.id } }), 50)
  assert.equal((await p.pages.listRuns({ id: script.id })).length, 50)

  let release = (): void => {}
  app.runPool.setRunner(
    () =>
      new Promise<RunResult>((resolve) => {
        release = () => resolve({ logs: [] })
      })
  )
  const first = p.run.execute(input)
  await sleep(20)
  await assert.rejects(p.run.execute(input), /already running/)
  release()
  await first
  app.runPool.setRunner(async () => ({ logs: [] }))
  await p.run.execute(input)

  const note = await p.pages.create({ spaceId: space.id, type: 'markdown', title: 'note' })
  const block = (source: string): Promise<RunResult> =>
    p.run.execute({ language: 'javascript', source, spaceId: space.id, pageId: note.id })
  app.runPool.setRunner(async () => {
    await sleep(20)
    return { logs: [] }
  })
  await Promise.all([block('1'), block('2')])
  await assert.rejects(Promise.all([block('3'), block('3')]), /already running/)
})

test('C11: concurrent moves leave a clean order, and an unknown neighbour means the end', async () => {
  const space = await p.spaces.create({ name: 'C11' })
  const ids: string[] = []
  for (const title of ['a', 'b', 'c', 'd', 'e']) {
    ids.push((await p.pages.create({ spaceId: space.id, type: 'markdown', title })).id)
  }
  await Promise.all([
    p.pages.move({ id: ids[0], folderId: null, beforeId: null }),
    p.pages.move({ id: ids[4], folderId: null, beforeId: ids[0] }),
    p.pages.move({ id: ids[2], folderId: null, beforeId: ids[1] })
  ])
  const rows = await prisma.page.findMany({ where: { spaceId: space.id } })
  assert.deepEqual(rows.map((row) => row.sortOrder).sort(), [0, 1, 2, 3, 4])
  await p.pages.move({ id: ids[1], folderId: null, beforeId: 'gone' })
  const tree = await p.spaces.getTree({ id: space.id })
  assert.equal(tree.pages.at(-1)?.id, ids[1])

  const first = await p.folders.create({ spaceId: space.id, name: 'x' })
  await p.folders.create({ spaceId: space.id, name: 'y' })
  await p.folders.create({ spaceId: space.id, name: 'z' })
  await p.folders.move({ id: first.id, parentId: null, beforeId: 'gone' })
  const order = (await p.spaces.getTree({ id: space.id })).folders.map((folder) => folder.name)
  assert.equal(order.at(-1), 'x')
})

test('C12: the trash purge runs on its own, not on getConfig, and spares locked pages', async () => {
  const space = await p.spaces.create({ name: 'C12' })
  const make = async (title: string, daysAgo: number, locked = false): Promise<string> => {
    const page = await p.pages.create({ spaceId: space.id, type: 'markdown', title })
    await prisma.page.update({
      where: { id: page.id },
      data: { deletedAt: new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000), locked }
    })
    return page.id
  }
  const old = await make('old', 31)
  const oldLocked = await make('old locked', 31, true)
  const recent = await make('recent', 29)
  await p.app.getConfig()
  assert.ok(await prisma.page.findUnique({ where: { id: old } }), 'getConfig no longer purges')
  assert.equal(await purgeExpiredTrash(prisma), 1)
  assert.equal(await prisma.page.findUnique({ where: { id: old } }), null)
  assert.ok(await prisma.page.findUnique({ where: { id: oldLocked } }))
  assert.ok(await prisma.page.findUnique({ where: { id: recent } }))
})

test('A2 and B6: run history is masked with every space, and a bad secret breaks nothing', async () => {
  const home = await p.spaces.create({ name: 'A2 home' })
  const other = await p.spaces.create({ name: 'A2 other' })
  await p.secrets.create({ spaceId: home.id, key: 'HOME_KEY', value: 'home-secret-1' })
  await p.secrets.create({ spaceId: other.id, key: 'OTHER_KEY', value: 'other-secret-2' })
  await prisma.secret.create({ data: { spaceId: home.id, key: 'BROKEN', valueEnc: sealedBroken } })
  const script = await p.pages.create({
    spaceId: home.id,
    type: 'javascript',
    title: 'leaky',
    content: 'x'
  })
  // A run as Paper 0.1.8 stored it: nothing redacted.
  await prisma.runRecord.create({
    data: {
      pageId: script.id,
      language: 'javascript',
      source: 'x',
      logs: JSON.stringify([{ level: 'log', message: 'home-secret-1 other-secret-2' }]),
      result: 'other-secret-2',
      error: null
    }
  })

  const [listed] = await p.pages.listRuns({ id: script.id })
  assert.equal(listed.logs[0].message, '$secret(HOME_KEY) $secret(OTHER_KEY)')
  assert.equal(listed.result, '$secret(OTHER_KEY)')

  const out = join(app.dir, 'a2-backup')
  mkdirSync(out)
  pickNext(out)
  const file = await p.spaces.exportBackup()
  const backup = readFileSync(file!, 'utf8')
  assert.ok(!backup.includes('home-secret-1') && !backup.includes('other-secret-2'))
  assert.ok(backup.includes('$secret(OTHER_KEY)'))

  assert.equal(await scrubRunHistory(prisma), 1)
  const stored = await prisma.runRecord.findFirstOrThrow({ where: { pageId: script.id } })
  assert.ok(!stored.logs.includes('home-secret-1') && stored.result === '$secret(OTHER_KEY)')
  assert.equal(await scrubRunHistory(prisma), 0, 'the scrub runs once')

  let seen: RunContext | null = null
  app.runPool.setRunner(async (_language, _source, context) => {
    seen = context
    return { logs: [], error: 'No secret named "BROKEN" in this space' }
  })
  const result = await p.run.execute({
    language: 'javascript',
    source: 'x',
    spaceId: home.id,
    pageId: script.id
  })
  assert.deepEqual({ ...(seen as RunContext | null)?.secrets }, { HOME_KEY: 'home-secret-1' })
  assert.equal(
    result.error,
    'Secret "BROKEN" could not be unlocked on this computer. Replace it from the space menu.'
  )
  app.runPool.setRunner(async () => ({ logs: [] }))
})

test('A7: a CSV too large to open is refused before it is read', async () => {
  const file = join(app.dir, 'huge.csv')
  writeFileSync(file, Buffer.alloc(26 * 1024 * 1024, 'a'))
  pickNext(file)
  await assert.rejects(p.app.pickCsv(), /"huge.csv" is too large \(26 MB\)/)
  const small = join(app.dir, 'small.csv')
  writeFileSync(small, 'a,b\n1,2\n')
  pickNext(small)
  assert.deepEqual(await p.app.pickCsv(), { name: 'small', content: 'a,b\n1,2\n', type: 'csv' })
})

test('pages.convert copies a page as another type next to the original', async () => {
  const space = await p.spaces.create({ name: 'Convert' })
  const folder = await p.folders.create({ spaceId: space.id, name: 'Data' })
  const csv = await p.pages.create({
    spaceId: space.id,
    folderId: folder.id,
    type: 'csv',
    title: 'orders',
    content: 'sku,qty\nTEA,3\nMUG,2\n'
  })

  const json = await p.pages.convert({ id: csv.id, to: 'json' })
  assert.equal(json.type, 'json')
  assert.equal(json.title, 'orders copy')
  assert.equal(json.folderId, folder.id)
  assert.deepEqual(JSON.parse(json.content), [
    { sku: 'TEA', qty: 3 },
    { sku: 'MUG', qty: 2 }
  ])
  assert.equal((await p.pages.get({ id: csv.id })).content, 'sku,qty\nTEA,3\nMUG,2\n')

  const again = await p.pages.convert({ id: csv.id, to: 'json' })
  assert.equal(again.title, 'orders copy 2')

  const back = await p.pages.convert({ id: json.id, to: 'csv' })
  assert.equal(back.content, 'sku,qty\nTEA,3\nMUG,2\n')

  const ts = await p.pages.create({
    spaceId: space.id,
    type: 'typescript',
    title: 'typed',
    content: "import orders from 'orders'\nconst n: number = orders.length\nconsole.log(n)\n"
  })
  const js = await p.pages.convert({ id: ts.id, to: 'javascript' })
  assert.equal(js.type, 'javascript')
  assert.match(js.content, /import orders from 'orders'/)
  assert.doesNotMatch(js.content, /: number/)

  await assert.rejects(p.pages.convert({ id: csv.id, to: 'typescript' }), /cannot become/)
  const bad = await p.pages.create({ spaceId: space.id, type: 'json', title: 'bad', content: '{' })
  await assert.rejects(p.pages.convert({ id: bad.id, to: 'csv' }), /not valid JSON/)
})
