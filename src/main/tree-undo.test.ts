import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import type { FolderNode, SpaceTree, TrashedFolder } from '../shared/api'
import { openTestApp } from './test-support/harness'

const app = await openTestApp()
after(() => app.close())
const { procedures: p, prisma } = app

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

async function page(
  spaceId: string,
  title: string,
  folderId: string | null = null
): Promise<string> {
  return (await p.pages.create({ spaceId, folderId, type: 'markdown', title })).id
}

async function folder(
  spaceId: string,
  name: string,
  parentId: string | null = null
): Promise<string> {
  return (await p.folders.create({ spaceId, parentId, name })).id
}

function titles(pages: Array<{ title: string }>): string[] {
  return pages.map((item) => item.title)
}

function findFolder(folders: FolderNode[], id: string): FolderNode | undefined {
  for (const item of folders) {
    if (item.id === id) return item
    const nested = findFolder(item.folders, id)
    if (nested) return nested
  }
  return undefined
}

async function folderRows(spaceId: string): Promise<unknown[]> {
  const rows = await prisma.folder.findMany({ where: { spaceId }, orderBy: { id: 'asc' } })
  return rows.map((row) => ({ ...row, updatedAt: null }))
}

/** A space with nested folders and pages in every state, in an order that is not alphabetical. */
async function library(name: string): Promise<{
  space: string
  top: string
  child: string
  deep: string
  beside: string
  ids: Record<'a' | 'b' | 'shelved' | 'binned' | 'd' | 'e' | 'root', string>
}> {
  const space = (await p.spaces.create({ name })).id
  const beside = await folder(space, 'Beside')
  const top = await folder(space, 'Top')
  const child = await folder(space, 'Child', top)
  const deep = await folder(space, 'Deep', child)
  await p.folders.update({ id: top, icon: 'Star', iconColor: 'rose' })
  await p.folders.move({ id: top, parentId: null, beforeId: beside })
  const ids = {
    a: await page(space, 'a', top),
    b: await page(space, 'b', top),
    shelved: await page(space, 'shelved', top),
    binned: await page(space, 'binned', top),
    d: await page(space, 'd', child),
    e: await page(space, 'e', deep),
    root: await page(space, 'root')
  }
  await p.pages.move({ id: ids.b, folderId: top, beforeId: ids.a })
  await p.pages.update({ id: ids.shelved, archived: true })
  await p.pages.delete({ id: ids.binned })
  return { space, top, child, deep, beside, ids }
}

async function sameTree(space: string, before: SpaceTree): Promise<void> {
  assert.deepEqual(await p.spaces.getTree({ id: space }), before)
}

test('trashing a folder returns what it removed, and restore puts all of it back', async () => {
  const lib = await library('U1')
  const before = await p.spaces.getTree({ id: lib.space })
  const rowsBefore = await folderRows(lib.space)
  assert.deepEqual(titles(findFolder(before.folders, lib.top)!.pages), ['b', 'a'])
  assert.deepEqual(
    before.folders.map((item) => item.name),
    ['Top', 'Beside']
  )
  await sleep(5)

  const removed = await p.folders.delete({ id: lib.top })
  assert.deepEqual(
    removed.folders.map((item) => item.name),
    ['Top', 'Child', 'Deep']
  )
  assert.equal(removed.folders[0].icon, 'Star')
  assert.equal(removed.pages.length, 6)
  assert.deepEqual(
    removed.pages.filter((item) => item.trashed).map((item) => item.id),
    [lib.ids.binned]
  )
  const gone = await p.spaces.getTree({ id: lib.space })
  assert.deepEqual(
    gone.folders.map((item) => item.name),
    ['Beside']
  )
  assert.equal(gone.trashedPages.length, 6)
  assert.equal(gone.archivedPages.length, 0)

  assert.deepEqual(await p.folders.restore(removed), { pages: 5, missing: 0 })
  // Same ids, names, icons, order, archive and trash, and the pages' old timestamps.
  await sameTree(lib.space, before)
  assert.deepEqual(await folderRows(lib.space), rowsBefore)
  const binned = await prisma.page.findUniqueOrThrow({ where: { id: lib.ids.binned } })
  assert.ok(binned.deletedAt, 'a page that was already in the trash stays there')
  assert.equal(binned.folderId, lib.top)
})

test('nested folder trashes undo in reverse order', async () => {
  const lib = await library('U2')
  const before = await p.spaces.getTree({ id: lib.space })
  const inner = await p.folders.delete({ id: lib.child })
  const outer = await p.folders.delete({ id: lib.top })
  assert.equal((await p.spaces.getTree({ id: lib.space })).folders.length, 1)

  // The inner folder's parent is gone until the outer one is back.
  await assert.rejects(p.folders.restore(inner), /That folder no longer exists/)
  await p.folders.restore(outer)
  await p.folders.restore(inner)
  await sameTree(lib.space, before)
})

test('a folder restore leaves out pages purged since and pages already restored', async () => {
  const lib = await library('U3')
  const removed = await p.folders.delete({ id: lib.top })
  await p.pages.purge({ id: lib.ids.a })
  await p.pages.restore({ id: lib.ids.d })

  assert.deepEqual(await p.folders.restore(removed), { pages: 3, missing: 1 })
  const tree = await p.spaces.getTree({ id: lib.space })
  const top = findFolder(tree.folders, lib.top)!
  assert.deepEqual(titles(top.pages), ['b'])
  assert.deepEqual(titles(findFolder(tree.folders, lib.child)!.pages), [])
  assert.deepEqual(titles(findFolder(tree.folders, lib.deep)!.pages), ['e'])
  assert.deepEqual(titles(tree.pages).sort(), ['d', 'root'])
  assert.deepEqual(titles(tree.archivedPages), ['shelved'])
})

test('a folder restore that cannot apply is refused and changes nothing', async () => {
  const lib = await library('U4')
  const other = (await p.spaces.create({ name: 'U4 other' })).id
  const away = await folder(other, 'Away')
  const stranger = await page(other, 'stranger')
  await p.pages.delete({ id: stranger })

  const removed = await p.folders.delete({ id: lib.top })
  const trashed = await p.spaces.getTree({ id: lib.space })
  const refused = async (input: TrashedFolder, why: RegExp): Promise<void> => {
    await assert.rejects(p.folders.restore(input), why)
    await sameTree(lib.space, trashed)
  }
  const [top, child, deep] = removed.folders

  await refused({ ...removed, spaceId: 'missing' }, /That space no longer exists/)
  await refused({ ...removed, folders: [top, deep, child] }, /cannot be put back/)
  await refused({ ...removed, folders: [top, { ...child, parentId: null }, deep] }, /cannot be/)
  await refused({ ...removed, folders: [top, child, { ...deep, id: child.id }] }, /cannot be/)
  await refused({ ...removed, folders: [{ ...top, parentId: top.id }, child, deep] }, /cannot be/)
  await refused({ ...removed, folders: [{ ...top, parentId: away }, child, deep] }, /same space/)
  await refused({ ...removed, folders: [{ ...top, parentId: 'gone' }, child, deep] }, /no longer/)
  await refused(
    { ...removed, pages: [...removed.pages, { ...removed.pages[0], folderId: lib.beside }] },
    /cannot be put back/
  )
  await refused(
    { ...removed, pages: [...removed.pages, { ...removed.pages[0], id: stranger }] },
    /cannot be put back/
  )
  await refused({ ...removed, pages: [...removed.pages, removed.pages[0]] }, /cannot be put back/)
  await refused({ ...removed, folders: [{ ...top, id: lib.beside }], pages: [] }, /already back/)
  await assert.rejects(p.folders.restore({ ...removed, folders: [] }))
  await assert.rejects(
    p.folders.restore({ ...removed, folders: [{ ...top, id: '../x' }, child, deep] })
  )
  assert.equal((await prisma.page.findUniqueOrThrow({ where: { id: stranger } })).folderId, null)

  await p.folders.restore(removed)
  await assert.rejects(p.folders.restore(removed), /already back/)
  await p.folders.delete({ id: lib.top })
  await p.spaces.delete({ id: lib.space })
  await assert.rejects(p.folders.restore(removed), /That space no longer exists/)
  await assert.rejects(p.folders.delete({ id: lib.top }), /That folder no longer exists/)
})

test('an undone trash puts a page back archived, with its old timestamp', async () => {
  const space = (await p.spaces.create({ name: 'U5' })).id
  const id = await page(space, 'kept')
  await p.pages.update({ id, archived: true })
  const before = await p.pages.get({ id })
  await sleep(5)

  await p.pages.delete({ id })
  assert.equal((await p.pages.get({ id })).archived, false)
  const back = await p.pages.restore({ id, archived: true, updatedAt: before.updatedAt })
  assert.deepEqual(back, before)

  await assert.rejects(p.pages.restore({ id, archived: true }), /not in the trash/)
  await assert.rejects(p.pages.restore({ id, updatedAt: 'soon' }))
  // A plain restore still works on its own and stamps the page.
  await p.pages.delete({ id })
  const plain = await p.pages.restore({ id })
  assert.equal(plain.archived, false)
  assert.ok(plain.updatedAt > before.updatedAt)
  const future = new Date(Date.now() + 60_000).toISOString()
  await p.pages.delete({ id })
  assert.ok((await p.pages.restore({ id, updatedAt: future })).updatedAt < future)
})

test('a page or folder can be copied straight to a place, inside its own space', async () => {
  const lib = await library('U6')
  const other = (await p.spaces.create({ name: 'U6 other' })).id
  const away = await folder(other, 'Away')

  const copy = await p.pages.duplicate({ id: lib.ids.root, folderId: lib.top, beforeId: lib.ids.a })
  assert.equal(copy.title, 'root copy')
  assert.equal(copy.folderId, lib.top)
  let tree = await p.spaces.getTree({ id: lib.space })
  assert.deepEqual(titles(findFolder(tree.folders, lib.top)!.pages), ['b', 'root copy', 'a'])

  const last = await p.pages.duplicate({ id: lib.ids.a, folderId: null })
  assert.equal(last.folderId, null)
  tree = await p.spaces.getTree({ id: lib.space })
  assert.deepEqual(titles(tree.pages), ['root', 'a copy'])

  // With no place given, a copy still lands beside the page it came from.
  const beside = await p.pages.duplicate({ id: lib.ids.b })
  assert.equal(beside.folderId, lib.top)
  assert.equal(beside.sortOrder, 0)

  await assert.rejects(p.pages.duplicate({ id: lib.ids.a, folderId: away }), /same space/)
  await assert.rejects(p.pages.duplicate({ id: 'missing' }), /That page no longer exists/)

  const twin = await p.folders.duplicate({ id: lib.child, parentId: null, beforeId: lib.beside })
  assert.equal(twin.name, 'Child copy')
  assert.equal(twin.parentId, null)
  tree = await p.spaces.getTree({ id: lib.space })
  assert.deepEqual(
    tree.folders.map((item) => item.name),
    ['Top', 'Child copy', 'Beside']
  )
  assert.deepEqual(titles(findFolder(tree.folders, twin.id)!.pages), ['d'])
  assert.deepEqual(
    findFolder(tree.folders, twin.id)!.folders.map((item) => item.name),
    ['Deep']
  )

  const count = await prisma.folder.count()
  await assert.rejects(p.folders.duplicate({ id: lib.top, parentId: lib.deep }), /into itself/)
  await assert.rejects(p.folders.duplicate({ id: lib.top, parentId: lib.top }), /into itself/)
  await assert.rejects(p.folders.duplicate({ id: lib.top, parentId: away }), /same space/)
  await assert.rejects(p.folders.duplicate({ id: 'missing' }), /That folder no longer exists/)
  assert.equal(await prisma.folder.count(), count)
})

test('moving back before the old neighbour restores the order', async () => {
  const space = (await p.spaces.create({ name: 'U7' })).id
  const dest = await folder(space, 'Dest')
  const ids: string[] = []
  for (const title of ['one', 'two', 'three', 'four']) ids.push(await page(space, title))
  // Never moved, so every page still sorts by title.
  const order = async (): Promise<string[]> => titles((await p.spaces.getTree({ id: space })).pages)
  assert.deepEqual(await order(), ['four', 'one', 'three', 'two'])
  const stamps = async (): Promise<Record<string, string>> =>
    Object.fromEntries(
      (await prisma.page.findMany({ where: { spaceId: space } })).map((row) => [
        row.title,
        row.updatedAt.toISOString()
      ])
    )
  const before = await stamps()
  await sleep(5)

  const [one] = ids
  await p.pages.move({ id: one, folderId: dest })
  assert.deepEqual(await order(), ['four', 'three', 'two'])
  await p.pages.move({ id: one, folderId: null, beforeId: ids[2] })
  assert.deepEqual(await order(), ['four', 'one', 'three', 'two'])

  await p.pages.move({ id: ids[3], folderId: null, beforeId: null })
  assert.deepEqual(await order(), ['one', 'three', 'two', 'four'])
  await p.pages.move({ id: ids[3], folderId: null, beforeId: one })
  assert.deepEqual(await order(), ['four', 'one', 'three', 'two'])

  // Only the pages that were moved count as changed; renumbered neighbours do not.
  const now = await stamps()
  assert.equal(now.two, before.two)
  assert.equal(now.three, before.three)
  assert.notEqual(now.one, before.one)

  await assert.rejects(p.pages.move({ id: 'missing' }), /That page no longer exists/)
  await assert.rejects(p.folders.move({ id: 'missing' }), /That folder no longer exists/)
  await assert.rejects(p.folders.update({ id: 'missing', name: 'x' }), /That folder no longer/)
  await assert.rejects(p.pages.update({ id: 'missing', title: 'x' }), /That page no longer/)
  await assert.rejects(p.pages.delete({ id: 'missing' }), /That page no longer exists/)
})
