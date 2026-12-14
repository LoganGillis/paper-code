import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { openTestApp } from './test-support/harness'

const app = await openTestApp()
after(() => app.close())
const { procedures: p, prisma } = app
const { seedIfEmpty } = await import('./seed')
const { DB_FLAGS, hasDbFlag } = await import('./db-flags')

test('C14: a seed that fails part way leaves nothing behind and can run again', async () => {
  await prisma.$executeRawUnsafe(
    `CREATE TRIGGER "test_fail_seed" BEFORE INSERT ON "Page" WHEN NEW."title" = 'Welcome'
     BEGIN SELECT RAISE(ABORT, 'boom'); END`
  )
  await assert.rejects(seedIfEmpty(prisma))
  await prisma.$executeRawUnsafe('DROP TRIGGER "test_fail_seed"')
  assert.equal(await prisma.space.count(), 0)
  assert.equal(await prisma.page.count(), 0)
  assert.equal(await hasDbFlag(prisma, DB_FLAGS.seeded), false)
})

test('C14: the sample space is seeded once and not again after every space is deleted', async () => {
  assert.equal(await seedIfEmpty(prisma), true)
  assert.equal((await p.app.getConfig()).seededThisLaunch, true)
  const [workshop] = await p.spaces.list()
  assert.equal(workshop.name, 'Workshop')
  assert.ok((await prisma.page.count({ where: { spaceId: workshop.id } })) > 5)
  assert.equal(await hasDbFlag(prisma, DB_FLAGS.seeded), true)

  await p.spaces.delete({ id: workshop.id })
  assert.equal(await seedIfEmpty(prisma), false)
  assert.equal((await p.app.getConfig()).seededThisLaunch, false)
  assert.equal(await prisma.space.count(), 0)
})
