import type { PrismaClient } from '../generated/prisma/client'
import { DB_FLAGS, hasDbFlag, setDbFlag } from './db-flags'
import { allSecretValues, redactStoredRun } from './run-secrets'
import { isSecretEncryptionAvailable } from './secrets'
import { dropUnusedImages, shareOldVersionImages } from './version-store'

const DAY_MS = 24 * 60 * 60 * 1000
const TRASH_DAYS = 30
const SCRUB_BATCH = 200

/** Deletes pages that have been in the trash for 30 days. Locked pages are never purged. */
export async function purgeExpiredTrash(prisma: PrismaClient, now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - TRASH_DAYS * DAY_MS)
  const { count } = await prisma.page.deleteMany({
    where: { deletedAt: { lt: cutoff }, locked: false }
  })
  return count
}

/**
 * Masks every space's secret values in stored run history, once. Paper 0.1.8 and older stored
 * runs unredacted. Waits for a later launch while secrets cannot be unsealed. Returns the number
 * of runs changed.
 */
export async function scrubRunHistory(prisma: PrismaClient): Promise<number> {
  if (await hasDbFlag(prisma, DB_FLAGS.runsScrubbed)) return 0
  if (!isSecretEncryptionAvailable()) return 0
  const secrets = allSecretValues(await prisma.space.findMany({ include: { secrets: true } }))
  let changed = 0
  let cursor: string | null = null
  while (secrets.length > 0) {
    const rows: Array<{ id: string; logs: string; result: string | null; error: string | null }> =
      await prisma.runRecord.findMany({
        select: { id: true, logs: true, result: true, error: true },
        orderBy: { id: 'asc' },
        take: SCRUB_BATCH,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {})
      })
    if (rows.length === 0) break
    for (const row of rows) {
      const clean = redactStoredRun(row, secrets)
      if (clean.logs === row.logs && clean.result === row.result && clean.error === row.error) {
        continue
      }
      await prisma.runRecord.update({
        where: { id: row.id },
        data: { logs: clean.logs, result: clean.result, error: clean.error }
      })
      changed += 1
    }
    cursor = rows[rows.length - 1].id
  }
  await setDbFlag(prisma, DB_FLAGS.runsScrubbed)
  return changed
}

/**
 * Moves images out of versions saved before versions shared them, once. Returns the number of
 * versions changed.
 */
export async function shareVersionImages(prisma: PrismaClient): Promise<number> {
  if (await hasDbFlag(prisma, DB_FLAGS.versionImagesShared)) return 0
  const changed = await shareOldVersionImages(prisma)
  await setDbFlag(prisma, DB_FLAGS.versionImagesShared)
  return changed
}

/**
 * Empties old trash now and once a day while Paper stays open, drops images no version uses,
 * and runs the one-time history passes.
 */
export function startMaintenance(prisma: PrismaClient): void {
  const purge = (): void => {
    purgeExpiredTrash(prisma)
      .then(() => dropUnusedImages(prisma))
      .catch((error) => console.error('Failed to empty the trash', error))
  }
  shareVersionImages(prisma)
    .catch((error) => console.error('Failed to share version images', error))
    .finally(purge)
  setInterval(purge, DAY_MS).unref()
  scrubRunHistory(prisma).catch((error) => console.error('Failed to scrub run history', error))
}
