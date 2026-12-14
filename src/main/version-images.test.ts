import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { openTestApp } from './test-support/harness'

const app = await openTestApp()
after(() => app.close())
const { procedures: p, prisma } = app
const { pickNext } = app.electron
const { shareVersionImages } = await import('./maintenance')
const { dropUnusedImages } = await import('./version-store')

const image = (seed: number): string =>
  `data:image/webp;base64,${Buffer.alloc(40_000, seed).toString('base64')}`
const doc = (text: string, images: string[]): string =>
  JSON.stringify({
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'text', text }] },
      ...images.map((src) => ({ type: 'image', attrs: { src, alt: '' } }))
    ]
  })

async function storedBytes(pageId: string): Promise<number> {
  const versions = await prisma.pageVersion.findMany({ where: { pageId } })
  const blobs = await prisma.imageBlob.findMany()
  return (
    versions.reduce((sum, row) => sum + row.content.length, 0) +
    blobs.reduce((sum, row) => sum + row.data.length, 0)
  )
}

test('versions share a page’s images instead of copying them', async () => {
  const space = await p.spaces.create({ name: 'Images' })
  const images = [1, 2, 3, 4, 5].map(image)
  const page = await p.pages.create({
    spaceId: space.id,
    type: 'markdown',
    title: 'Photos',
    content: doc('v0', images)
  })
  for (let i = 1; i <= 9; i += 1) {
    await p.pages.update({ id: page.id, content: doc(`v${i}`, images) })
    await p.pages.snapshot({ id: page.id })
  }
  const count = await prisma.pageVersion.count({ where: { pageId: page.id } })
  assert.ok(count >= 9, `${count} versions`)
  const full = doc('v0', images).length
  assert.ok(
    (await storedBytes(page.id)) < full * 1.5,
    `history holds ${await storedBytes(page.id)} for a ${full}-character page`
  )
  assert.equal(await prisma.imageBlob.count(), 5)

  const listed = await p.pages.listVersions({ id: page.id })
  assert.ok(listed.every((row) => !('content' in row) && row.size === full))
  const oldest = listed.at(-1)!
  const loaded = await p.pages.getVersion({ id: page.id, versionId: oldest.id })
  assert.equal(loaded.content, doc('v0', images))
  await assert.rejects(
    p.pages.getVersion({ id: space.id, versionId: oldest.id }),
    /no longer exists/
  )

  const restored = await p.pages.restoreVersion({ id: page.id, versionId: oldest.id })
  assert.equal(restored.content, doc('v0', images))
})

test('images no version uses are dropped, and a purge drops its page’s', async () => {
  const space = await p.spaces.create({ name: 'Purge' })
  const page = await p.pages.create({
    spaceId: space.id,
    type: 'markdown',
    title: 'Only',
    content: doc('a', [image(9)])
  })
  await p.pages.snapshot({ id: page.id })
  const before = await prisma.imageBlob.count()
  await p.pages.delete({ id: page.id })
  await p.pages.purge({ id: page.id })
  assert.equal(await prisma.imageBlob.count(), before - 1)
  assert.equal(await dropUnusedImages(prisma), 0)
})

test('versions saved before sharing are moved over once, and stay whole', async () => {
  const space = await p.spaces.create({ name: 'Old' })
  const page = await p.pages.create({ spaceId: space.id, type: 'markdown', title: 'Old' })
  const content = doc('old', [image(20), image(21)])
  const row = await prisma.pageVersion.create({
    data: { pageId: page.id, title: 'Old', content, size: content.length }
  })
  assert.ok((await shareVersionImages(prisma)) >= 1)
  const stored = await prisma.pageVersion.findUniqueOrThrow({ where: { id: row.id } })
  assert.ok(stored.content.length < 1000)
  assert.equal(
    (await p.pages.getVersion({ id: page.id, versionId: row.id })).content,
    content,
    'the version reads back as it was'
  )
  assert.equal(await shareVersionImages(prisma), 0, 'runs once')
})

test('a backup carries version images and imports them back', async () => {
  const space = await p.spaces.create({ name: 'Backed up' })
  const images = [image(30), image(31)]
  const page = await p.pages.create({
    spaceId: space.id,
    type: 'markdown',
    title: 'Album',
    content: doc('first', images)
  })
  await p.pages.update({ id: page.id, content: doc('second', images) })
  await p.pages.snapshot({ id: page.id })

  const out = mkdtempSync(join(app.dir, 'backup-images-'))
  pickNext(out)
  const file = (await p.spaces.exportBackup())!
  const raw = readFileSync(file, 'utf8')
  // Once in the page, once in `images`: not again for each version.
  assert.equal(raw.split(images[0]).length - 1, 2)

  pickNext(file)
  await p.spaces.importBackup()
  const spaces = await p.spaces.list()
  const copies = spaces.filter((item) => item.name === 'Backed up')
  assert.equal(copies.length, 2)
  const tree = await p.spaces.getTree({ id: copies.find((item) => item.id !== space.id)!.id })
  const copy = tree.pages.find((item) => item.title === 'Album')!
  const versions = await p.pages.listVersions({ id: copy.id })
  const texts = await Promise.all(
    versions.map(
      async (row) => (await p.pages.getVersion({ id: copy.id, versionId: row.id })).content
    )
  )
  assert.ok(texts.includes(doc('first', images)))
  assert.equal((await p.pages.get({ id: copy.id })).content, doc('second', images))
})
