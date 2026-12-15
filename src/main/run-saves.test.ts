import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import type { RunReply } from '../shared/run-limits'
import { openTestApp } from './test-support/harness'

const app = await openTestApp()
after(() => app.close())
const { procedures: p, prisma } = app

/** Makes the script process answer with `reply`, as if the script had saved these pages. */
function answer(reply: RunReply): void {
  app.runPool.setRunner(async () => reply)
}

async function setup(name: string): Promise<{
  spaceId: string
  folderId: string
  scriptId: string
  run: (source?: string) => ReturnType<typeof p.run.execute>
}> {
  const space = await p.spaces.create({ name })
  const folder = await p.folders.create({ spaceId: space.id, name: 'Reports' })
  const script = await p.pages.create({
    spaceId: space.id,
    folderId: folder.id,
    type: 'javascript',
    title: 'make',
    content: 'x'
  })
  return {
    spaceId: space.id,
    folderId: folder.id,
    scriptId: script.id,
    run: (source = 'x') =>
      p.run.execute({ language: 'javascript', source, spaceId: space.id, pageId: script.id })
  }
}

after(() => app.runPool.setRunner(async () => ({ logs: [] })))

test('a run creates the pages it saved next to the script', async () => {
  const { run, spaceId, folderId } = await setup('Saves create')
  answer({
    logs: [],
    saves: [
      { type: 'json', title: 'orders', content: '[\n  {\n    "a": 1\n  }\n]\n' },
      { type: 'csv', title: 'orders', content: 'a\n1\n' }
    ]
  })
  const result = await run()
  assert.equal(result.error, undefined)
  assert.deepEqual(
    result.saved?.map(({ title, type, action, spaceId: home }) => [title, type, action, home]),
    [
      ['orders', 'json', 'created', spaceId],
      ['orders', 'csv', 'created', spaceId]
    ]
  )
  assert.equal(result.unsaved, undefined)
  assert.ok(!('saves' in result))
  const json = await prisma.page.findUniqueOrThrow({ where: { id: result.saved?.[0].id } })
  assert.equal(json.folderId, folderId)
  assert.equal(json.type, 'json')
  assert.equal(json.content, '[\n  {\n    "a": 1\n  }\n]\n')
})

test('a save replaces a page of the same title and type after a snapshot', async () => {
  const { run, spaceId, folderId } = await setup('Saves replace')
  const existing = await p.pages.create({
    spaceId,
    folderId,
    type: 'csv',
    title: 'summary',
    content: 'old\n1\n'
  })
  const elsewhere = await p.pages.create({ spaceId, type: 'csv', title: 'summary', content: 'x\n' })
  const archived = await p.pages.create({
    spaceId,
    folderId,
    type: 'json',
    title: 'summary',
    content: '1'
  })
  await p.pages.update({ id: archived.id, archived: true })
  answer({
    logs: [],
    saves: [
      { type: 'csv', title: 'summary', content: 'new\n2\n' },
      { type: 'json', title: 'summary', content: '2\n' }
    ]
  })
  const result = await run()
  assert.deepEqual(
    result.saved?.map((page) => [page.id === existing.id, page.action]),
    [
      [true, 'replaced'],
      [false, 'created']
    ]
  )
  const now = await prisma.page.findUniqueOrThrow({ where: { id: existing.id } })
  assert.equal(now.content, 'new\n2\n')
  const versions = await prisma.pageVersion.findMany({ where: { pageId: existing.id } })
  assert.ok(versions.some((version) => version.content === 'old\n1\n'))
  assert.equal(
    (await prisma.page.findUniqueOrThrow({ where: { id: elsewhere.id } })).content,
    'x\n'
  )
  assert.equal((await prisma.page.findUniqueOrThrow({ where: { id: archived.id } })).content, '1')
})

test('a locked page and a shared title are reported, and the rest is saved', async () => {
  const { run, spaceId, folderId } = await setup('Saves locked')
  const frozen = await p.pages.create({
    spaceId,
    folderId,
    type: 'csv',
    title: 'Frozen',
    content: 'a\n1\n'
  })
  await p.pages.update({ id: frozen.id, locked: true })
  await p.pages.create({ spaceId, folderId, type: 'json', title: 'Twin', content: '1' })
  await p.pages.create({ spaceId, folderId, type: 'json', title: 'Twin', content: '2' })
  answer({
    logs: [],
    saves: [
      { type: 'csv', title: 'Frozen', content: 'a\n2\n' },
      { type: 'json', title: 'Twin', content: '3\n' },
      { type: 'json', title: 'fine', content: '4\n' }
    ]
  })
  const result = await run()
  assert.deepEqual(
    result.saved?.map((page) => page.title),
    ['fine']
  )
  assert.deepEqual(result.unsaved, [
    { title: 'Frozen', type: 'csv', reason: '"Frozen" is locked, so it was not replaced.' },
    {
      title: 'Twin',
      type: 'json',
      reason: '2 JSON pages here are titled "Twin". Rename one so the save knows which to replace.'
    }
  ])
  assert.equal(
    (await prisma.page.findUniqueOrThrow({ where: { id: frozen.id } })).content,
    'a\n1\n'
  )
})

test('a failed run saves nothing and says so', async () => {
  const { run, spaceId } = await setup('Saves failed')
  answer({ logs: [], error: 'boom', saves: [{ type: 'json', title: 'never', content: '1\n' }] })
  const result = await run()
  assert.equal(result.saved, undefined)
  assert.deepEqual(result.unsaved, [
    { title: 'never', type: 'json', reason: 'The script failed, so nothing was saved.' }
  ])
  assert.equal(await prisma.page.count({ where: { spaceId, title: 'never' } }), 0)
})

test('a Guide run only logs what it would have saved', async () => {
  const { spaceId } = await setup('Saves guide')
  answer({ logs: [], saves: [{ type: 'csv', title: 'orders copy', content: 'a\n1\n2\n' }] })
  const before = await prisma.page.count()
  const result = await p.run.execute({
    language: 'javascript',
    source: 'x',
    spaceId,
    pageId: 'paper:guide'
  })
  assert.equal(await prisma.page.count(), before)
  assert.equal(result.saved, undefined)
  assert.equal(result.unsaved, undefined)
  assert.deepEqual(result.logs, [
    {
      level: 'info',
      message:
        'The Guide does not save pages. Elsewhere this would save the CSV page "orders copy" (3 lines).'
    }
  ])
})

test('secrets are masked in saved pages, and a malformed save is refused', async () => {
  const { run, spaceId } = await setup('Saves secrets')
  await p.secrets.create({ spaceId, key: 'API_KEY', value: 'sk-live-998877' })
  answer({
    logs: [],
    saves: [
      { type: 'json', title: 'leak', content: '{\n  "key": "sk-live-998877"\n}\n' },
      { type: 'csv', title: 'bad/name', content: 'a\n' }
    ]
  })
  const result = await run()
  const page = await prisma.page.findUniqueOrThrow({ where: { id: result.saved?.[0].id } })
  assert.equal(page.content, '{\n  "key": "$secret(API_KEY)"\n}\n')
  assert.equal(result.unsaved?.[0].title, 'bad/name')
  assert.match(result.unsaved?.[0].reason ?? '', /has a slash/)
})
