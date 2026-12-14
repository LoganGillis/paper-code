import assert from 'node:assert/strict'
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
  mkdirSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import Database from 'better-sqlite3'
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3'
import { PrismaClient } from '../generated/prisma/client'
import {
  applySqlMigrations,
  isAlreadyAppliedStep,
  splitSqlStatements,
  sqliteFileUrl
} from './migrate'

const migrationsDir = join(dirname(fileURLToPath(import.meta.url)), '../../prisma/migrations')
const trashId = '20260819120000_trash_lock_history'
// A 0.1.3 database has nothing newer than the trash migration.
const inLegacy = (id: string): boolean => id <= trashId
const repairId = '20261214120000_repair_cross_space_folders'

function migrationIds(): string[] {
  return readdirSync(migrationsDir)
    .filter((name) => name !== 'migration_lock.toml')
    .sort()
}

function columnNames(db: Database.Database, table: string): string[] {
  return (db.prepare(`PRAGMA table_info("${table}")`).all() as Array<{ name: string }>).map(
    (row) => row.name
  )
}

/** 0.1.3 dropped every statement chunk that began with a `--` comment, then marked the file applied. */
function applyBroken(db: Database.Database, id: string): void {
  const sql = readFileSync(join(migrationsDir, id, 'migration.sql'), 'utf8')
  const statements = sql
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part.length > 0 && !part.startsWith('--'))
  for (const statement of statements) db.exec(statement)
  db.prepare('INSERT INTO _migrations (id) VALUES (?)').run(id)
}

function applyWholeFile(db: Database.Database, id: string): void {
  db.exec(readFileSync(join(migrationsDir, id, 'migration.sql'), 'utf8'))
  db.prepare('INSERT INTO _migrations (id) VALUES (?)').run(id)
}

function openMigrated(path: string): Database.Database {
  const db = new Database(path)
  db.exec(
    `CREATE TABLE _migrations (id TEXT PRIMARY KEY, applied_at DATETIME DEFAULT CURRENT_TIMESTAMP)`
  )
  return db
}

test('sqlite file url keeps a Windows path absolute after the adapter strips file:', () => {
  const url = sqliteFileUrl('C:\\Users\\Logan\\AppData\\Roaming\\Paper\\app.db')
  assert.equal(url, 'file:C:/Users/Logan/AppData/Roaming/Paper/app.db')
  assert.equal(url.replace(/^file:/, ''), 'C:/Users/Logan/AppData/Roaming/Paper/app.db')
})

test('a 0.1.3 database missing deletedAt is repaired and readable by Prisma', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'paper-migrate-'))
  const databasePath = join(dir, 'app.db')
  try {
    const db = openMigrated(databasePath)
    for (const id of readdirSync(migrationsDir)
      .filter((name) => name !== 'migration_lock.toml' && inLegacy(name))
      .sort()) {
      if (id === trashId) applyBroken(db, id)
      else applyWholeFile(db, id)
    }
    assert.equal(columnNames(db, 'Page').includes('deletedAt'), false)
    db.close()

    applySqlMigrations(databasePath, [migrationsDir])

    const check = new Database(databasePath)
    assert.equal(columnNames(check, 'Page').includes('deletedAt'), true)
    assert.equal(columnNames(check, 'Page').includes('locked'), true)
    const version = check
      .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'PageVersion'`)
      .get()
    const run = check
      .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'RunRecord'`)
      .get()
    assert.ok(version)
    assert.ok(run)
    check.close()

    const prisma = new PrismaClient({
      adapter: new PrismaBetterSqlite3({ url: sqliteFileUrl(databasePath) })
    })
    try {
      const pages = await prisma.page.findMany()
      assert.equal(pages.length, 0)
    } finally {
      await prisma.$disconnect()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('repair adds deletedAt when the migration directory is missing', () => {
  const dir = mkdtempSync(join(tmpdir(), 'paper-migrate-'))
  const databasePath = join(dir, 'app.db')
  try {
    const db = openMigrated(databasePath)
    for (const id of readdirSync(migrationsDir)
      .filter((name) => name !== 'migration_lock.toml' && inLegacy(name))
      .sort()) {
      if (id === trashId) applyBroken(db, id)
      else applyWholeFile(db, id)
    }
    db.close()

    applySqlMigrations(databasePath, [join(dir, 'missing-migrations')])

    const check = new Database(databasePath)
    assert.equal(columnNames(check, 'Page').includes('deletedAt'), true)
    assert.ok(check.prepare(`SELECT name FROM sqlite_master WHERE name = 'PageVersion'`).get())
    check.close()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('CRLF migration files still add deletedAt', () => {
  const dir = mkdtempSync(join(tmpdir(), 'paper-migrate-'))
  const databasePath = join(dir, 'app.db')
  const crlfDir = join(dir, 'migrations')
  try {
    for (const id of readdirSync(migrationsDir).filter((name) => name !== 'migration_lock.toml')) {
      const sql = readFileSync(join(migrationsDir, id, 'migration.sql'), 'utf8').replace(
        /\n/g,
        '\r\n'
      )
      mkdirSync(join(crlfDir, id), { recursive: true })
      writeFileSync(join(crlfDir, id, 'migration.sql'), sql)
    }

    const db = openMigrated(databasePath)
    for (const id of readdirSync(migrationsDir)
      .filter((name) => name !== 'migration_lock.toml' && inLegacy(name))
      .sort()) {
      if (id === trashId) applyBroken(db, id)
      else applyWholeFile(db, id)
    }
    db.close()

    applySqlMigrations(databasePath, [crlfDir])

    const check = new Database(databasePath)
    assert.equal(columnNames(check, 'Page').includes('deletedAt'), true)
    check.close()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('splitSqlStatements ignores semicolons in quotes and comments', () => {
  const sql = `-- note; here\nCREATE TABLE "a;b" (x TEXT DEFAULT 'x;y');\n/* c; d */ INSERT INTO t VALUES ('it''s;');\n`
  assert.deepEqual(splitSqlStatements(sql), [
    `CREATE TABLE "a;b" (x TEXT DEFAULT 'x;y')`,
    `INSERT INTO t VALUES ('it''s;')`
  ])
})

test('a failing migration rolls back fully and is not recorded', () => {
  const dir = mkdtempSync(join(tmpdir(), 'paper-migrate-tx-'))
  const migrations = join(dir, 'migrations')
  mkdirSync(join(migrations, '001_ok'), { recursive: true })
  mkdirSync(join(migrations, '002_bad'), { recursive: true })
  writeFileSync(join(migrations, '001_ok', 'migration.sql'), 'CREATE TABLE "Space" (id TEXT);')
  writeFileSync(
    join(migrations, '002_bad', 'migration.sql'),
    'CREATE TABLE "Half" (id TEXT);\nINSERT INTO "Nope" VALUES (1);'
  )
  const databasePath = join(dir, 'app.db')
  try {
    assert.throws(() => applySqlMigrations(databasePath, [migrations]), /no such table: Nope/)
    const db = new Database(databasePath)
    const tables = (
      db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all() as { name: string }[]
    ).map((row) => row.name)
    const ids = (db.prepare('SELECT id FROM _migrations').all() as { id: string }[]).map(
      (row) => row.id
    )
    db.close()
    assert.ok(tables.includes('Space'))
    assert.ok(!tables.includes('Half'))
    assert.deepEqual(ids, ['001_ok'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('isAlreadyAppliedStep matches only the exact table, index, or column', () => {
  assert.equal(
    isAlreadyAppliedStep('CREATE TABLE "Page" (id TEXT)', 'table "Page" already exists'),
    true
  )
  assert.equal(
    isAlreadyAppliedStep('CREATE UNIQUE INDEX "A_b" ON "A"("b")', 'index A_b already exists'),
    true
  )
  assert.equal(
    isAlreadyAppliedStep(
      'ALTER TABLE "Page" ADD COLUMN "locked" BOOLEAN',
      'duplicate column name: locked'
    ),
    true
  )
  assert.equal(
    isAlreadyAppliedStep('CREATE TABLE "Page" (id TEXT)', 'table "Other" already exists'),
    false
  )
  assert.equal(isAlreadyAppliedStep('CREATE VIEW "v" AS SELECT 1', 'view v already exists'), false)
  assert.equal(
    isAlreadyAppliedStep('ALTER TABLE "Page" ADD COLUMN "a" TEXT', 'duplicate column name: b'),
    false
  )
  assert.equal(
    isAlreadyAppliedStep('INSERT INTO "Page" VALUES (1)', 'table Page already exists'),
    false
  )
})

test('a replayed 0.1.3 migration rethrows anything but the known already-applied steps', () => {
  const dir = mkdtempSync(join(tmpdir(), 'paper-migrate-replay-'))
  const migrations = join(dir, 'migrations')
  mkdirSync(join(migrations, '001_base'), { recursive: true })
  mkdirSync(join(migrations, '002_replay'), { recursive: true })
  writeFileSync(
    join(migrations, '001_base', 'migration.sql'),
    'CREATE TABLE "Space" (id TEXT);\nCREATE TABLE "Thing" (id TEXT);\nCREATE VIEW "v" AS SELECT 1;'
  )
  writeFileSync(
    join(migrations, '002_replay', 'migration.sql'),
    'CREATE TABLE "Thing" (id TEXT);\nCREATE VIEW "v" AS SELECT 2;'
  )
  const databasePath = join(dir, 'app.db')
  try {
    assert.throws(() => applySqlMigrations(databasePath, [migrations]), /view "v" already exists/)
    const db = new Database(databasePath)
    const ids = (db.prepare('SELECT id FROM _migrations').all() as { id: string }[]).map(
      (row) => row.id
    )
    db.close()
    assert.deepEqual(ids, ['001_base'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('an up-to-date database stops on a broken new migration instead of being repaired', () => {
  const cases = [
    'ALTER TABLE "Page" ADD COLUMN "x1" TEXT;\nTHIS IS NOT SQL;',
    'CREATE TABLE "T2" (id TEXT);\nINSERT INTO "NoSuchTable" VALUES (1);',
    'CREATE TABLE "Page" (id TEXT);\nSELECT bogus FROM;'
  ]
  for (const sql of cases) {
    const dir = mkdtempSync(join(tmpdir(), 'paper-migrate-current-'))
    const migrations = join(dir, 'migrations')
    cpSync(migrationsDir, migrations, { recursive: true })
    const databasePath = join(dir, 'app.db')
    try {
      applySqlMigrations(databasePath, [migrations])
      mkdirSync(join(migrations, '99999999_broken'))
      writeFileSync(join(migrations, '99999999_broken', 'migration.sql'), sql)
      assert.throws(() => applySqlMigrations(databasePath, [migrations]))
      const db = new Database(databasePath)
      const ids = (db.prepare('SELECT id FROM _migrations').all() as { id: string }[]).map(
        (row) => row.id
      )
      const pageColumns = columnNames(db, 'Page')
      db.close()
      assert.ok(pageColumns.includes('deletedAt'))
      assert.ok(!pageColumns.includes('x1'))
      assert.ok(!ids.includes('99999999_broken'))
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }
})

test('the repair migration moves pages and folders filed under another space to their root', () => {
  const dir = mkdtempSync(join(tmpdir(), 'paper-migrate-repair-'))
  const databasePath = join(dir, 'app.db')
  try {
    const db = openMigrated(databasePath)
    for (const id of migrationIds().filter((name) => name !== repairId)) applyWholeFile(db, id)
    db.pragma('foreign_keys = OFF')
    const insertSpace = db.prepare(
      `INSERT INTO "Space" (id, name, updatedAt) VALUES (?, ?, CURRENT_TIMESTAMP)`
    )
    const insertFolder = db.prepare(
      `INSERT INTO "Folder" (id, name, spaceId, parentId, updatedAt) VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)`
    )
    const insertPage = db.prepare(
      `INSERT INTO "Page" (id, title, type, spaceId, folderId, updatedAt) VALUES (?, ?, 'markdown', ?, ?, CURRENT_TIMESTAMP)`
    )
    insertSpace.run('a', 'A')
    insertSpace.run('b', 'B')
    insertFolder.run('fa', 'In A', 'a', null)
    insertFolder.run('fb', 'In B', 'b', null)
    insertFolder.run('fa-child', 'Child', 'a', 'fa')
    insertFolder.run('stray-folder', 'Stray', 'a', 'fb')
    insertPage.run('kept', 'Kept', 'a', 'fa-child')
    insertPage.run('stray', 'Stray', 'a', 'fb')
    insertPage.run('dangling', 'Dangling', 'a', 'gone')
    db.close()

    applySqlMigrations(databasePath, [migrationsDir])

    const check = new Database(databasePath)
    const folder = (id: string): unknown =>
      (check.prepare('SELECT parentId FROM "Folder" WHERE id = ?').get(id) as { parentId: unknown })
        .parentId
    const page = (id: string): unknown =>
      (check.prepare('SELECT folderId FROM "Page" WHERE id = ?').get(id) as { folderId: unknown })
        .folderId
    assert.equal(folder('fa-child'), 'fa')
    assert.equal(folder('stray-folder'), null)
    assert.equal(page('kept'), 'fa-child')
    assert.equal(page('stray'), null)
    assert.equal(page('dangling'), null)
    check.close()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a database from an earlier launch is marked seeded; a new one is not', () => {
  const dir = mkdtempSync(join(tmpdir(), 'paper-migrate-seeded-'))
  try {
    const fresh = join(dir, 'fresh.db')
    applySqlMigrations(fresh, [migrationsDir])
    const first = new Database(fresh)
    assert.equal(first.pragma('user_version', { simple: true }), 0)
    first.close()

    applySqlMigrations(fresh, [migrationsDir])
    const again = new Database(fresh)
    assert.equal(again.pragma('user_version', { simple: true }), 1)
    again.close()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
