import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3'
import { PrismaClient } from '../generated/prisma/client'
import { lockDatabase, withDbLock } from './db-lock'
import { applySqlMigrations, sqliteFileUrl } from './migrate'

const migrationsDir = join(dirname(fileURLToPath(import.meta.url)), '../../prisma/migrations')
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

function openDatabase(): { base: PrismaClient; dir: string } {
  const dir = mkdtempSync(join(tmpdir(), 'paper-db-lock-'))
  const databasePath = join(dir, 'app.db')
  applySqlMigrations(databasePath, [migrationsDir])
  const base = new PrismaClient({
    adapter: new PrismaBetterSqlite3({ url: sqliteFileUrl(databasePath) })
  })
  return { base, dir }
}

test('the lock runs holders one at a time, in order, and lets a holder call itself', async () => {
  const order: string[] = []
  const hold = (name: string, ms: number): Promise<void> =>
    withDbLock(async () => {
      order.push(`${name} start`)
      await sleep(ms)
      await withDbLock(async () => {
        order.push(`${name} nested`)
      })
      order.push(`${name} end`)
    })
  await Promise.all([hold('a', 20), hold('b', 1), hold('c', 1)])
  assert.deepEqual(order, [
    'a start',
    'a nested',
    'a end',
    'b start',
    'b nested',
    'b end',
    'c start',
    'c nested',
    'c end'
  ])
})

test('work a holder leaves behind queues for the lock once the holder is done', async () => {
  const order: string[] = []
  let leftover: Promise<void> = Promise.resolve()
  await withDbLock(async () => {
    leftover = sleep(10).then(() =>
      withDbLock(async () => {
        order.push('leftover')
      })
    )
  })
  const next = withDbLock(async () => {
    order.push('next start')
    await sleep(30)
    order.push('next end')
  })
  await Promise.all([leftover, next])
  assert.deepEqual(order, ['next start', 'next end', 'leftover'])
})

test('without the lock a rolled-back transaction takes an unrelated save with it', async () => {
  const { base, dir } = openDatabase()
  try {
    const space = await base.space.create({ data: { name: 'S' } })
    const page = await base.page.create({
      data: { spaceId: space.id, title: 'p', type: 'markdown', content: 'v1' }
    })
    const failing = base
      .$transaction(async (tx) => {
        await tx.space.findMany()
        await sleep(50)
        throw new Error('rolled back')
      })
      .catch(() => null)
    await sleep(10)
    await base.page.update({ where: { id: page.id }, data: { content: 'v2' } })
    await failing
    const after = await base.page.findUniqueOrThrow({ where: { id: page.id } })
    assert.equal(after.content, 'v1', 'the race this lock exists for')
  } finally {
    await base.$disconnect()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('with the lock no save is lost to a transaction that rolls back', async () => {
  const { base, dir } = openDatabase()
  const { client, transaction } = lockDatabase(base)
  try {
    const space = await client.space.create({ data: { name: 'S' } })
    const page = await client.page.create({
      data: { spaceId: space.id, title: 'p', type: 'markdown', content: 'v1' }
    })
    let lost = 0
    for (let i = 0; i < 200; i += 1) {
      const failing = transaction(async (tx) => {
        await tx.space.findMany()
        // Calls on the shared client from inside the transaction pass straight through.
        await client.space.count()
        await client.$queryRawUnsafe('PRAGMA user_version')
        await sleep(2)
        throw new Error('rolled back')
      }).catch(() => null)
      await sleep(0)
      await client.page.update({ where: { id: page.id }, data: { content: `edit ${i}` } })
      await failing
      const now = await client.page.findUniqueOrThrow({ where: { id: page.id } })
      if (now.content !== `edit ${i}`) lost += 1
    }
    assert.equal(lost, 0)

    const order: string[] = []
    const slow = transaction(async (tx) => {
      order.push('transaction start')
      await sleep(30)
      await tx.space.count()
      order.push('transaction end')
    })
    await sleep(5)
    await client.$queryRawUnsafe('SELECT 1')
    order.push('raw query')
    await slow
    assert.deepEqual(order, ['transaction start', 'transaction end', 'raw query'])
  } finally {
    await base.$disconnect()
    rmSync(dir, { recursive: true, force: true })
  }
})
