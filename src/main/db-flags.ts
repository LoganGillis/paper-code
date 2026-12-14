/**
 * One-time markers kept as bits of SQLite's `PRAGMA user_version`, so they need no schema change
 * and go with the database file: a new database starts with none set.
 */
export const DB_FLAGS = {
  /** The sample space was created once; never seed again, even when every space is deleted. */
  seeded: 1,
  /** Run history written before redaction (Paper 0.1.8 and older) was scrubbed. */
  runsScrubbed: 2,
  /** Versions saved before images were shared had theirs moved to `ImageBlob`. */
  versionImagesShared: 4
} as const

export type DbFlag = (typeof DB_FLAGS)[keyof typeof DB_FLAGS]

type Raw = {
  $queryRawUnsafe: <T = unknown>(query: string) => PromiseLike<T>
  $executeRawUnsafe: (query: string) => PromiseLike<number>
}

async function readVersion(db: Raw): Promise<number> {
  const rows =
    await db.$queryRawUnsafe<Array<{ user_version: number | bigint }>>('PRAGMA user_version')
  return Number(rows[0]?.user_version ?? 0)
}

export async function hasDbFlag(db: Raw, flag: DbFlag): Promise<boolean> {
  return ((await readVersion(db)) & flag) !== 0
}

export async function setDbFlag(db: Raw, flag: DbFlag): Promise<void> {
  const next = (await readVersion(db)) | flag
  await db.$executeRawUnsafe(`PRAGMA user_version = ${Math.trunc(next)}`)
}
