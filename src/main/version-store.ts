import { createHash } from 'node:crypto'
import type { Tx } from './db-lock'

/** Image `data:` URLs at least this long are stored once in `ImageBlob` and shared by versions. */
export const SHARED_IMAGE_MIN = 512
export const IMAGE_REF_PREFIX = 'paper-image:'

const DATA_URL = /data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/]+={0,2}/gi
const IMAGE_REF = /paper-image:([0-9a-f]{64})/g

type Db = Pick<Tx, 'pageVersion' | 'imageBlob' | 'versionImage'>

export type Deflated = { content: string; images: Map<string, string> }

export function imageHash(url: string): string {
  return createHash('sha256').update(url).digest('hex')
}

/** `content` with each large image data URL swapped for a `paper-image:<sha256>` reference. */
export function deflateImages(content: string): Deflated {
  const images = new Map<string, string>()
  if (!content.includes('data:image/')) return { content, images }
  const out = content.replace(DATA_URL, (url) => {
    if (url.length < SHARED_IMAGE_MIN) return url
    const hash = imageHash(url)
    images.set(hash, url)
    return `${IMAGE_REF_PREFIX}${hash}`
  })
  return { content: out, images }
}

/** Puts back the data URLs {@link deflateImages} took out. Unknown references stay as they are. */
export function inflateImages(content: string, images: ReadonlyMap<string, string>): string {
  if (images.size === 0 || !content.includes(IMAGE_REF_PREFIX)) return content
  return content.replace(IMAGE_REF, (ref, hash: string) => images.get(hash) ?? ref)
}

/** Every hash `content` refers to. */
export function imageRefs(content: string): string[] {
  return [...new Set([...content.matchAll(IMAGE_REF)].map((match) => match[1]))]
}

async function saveBlobs(db: Db, images: Map<string, string>): Promise<void> {
  for (const [hash, data] of images) {
    await db.imageBlob.upsert({
      where: { hash },
      create: { hash, data, size: data.length },
      update: {}
    })
  }
}

/** Stores a version, its images shared with every other version that has them. */
export async function insertVersion(
  db: Db,
  version: {
    pageId: string
    title: string
    description: string
    content: string
    createdAt?: Date
  },
  deflated: Deflated = deflateImages(version.content)
): Promise<{
  id: string
  pageId: string
  title: string
  content: string
  description: string
  size: number
  createdAt: Date
}> {
  await saveBlobs(db, deflated.images)
  return db.pageVersion.create({
    data: {
      pageId: version.pageId,
      title: version.title,
      description: version.description,
      content: deflated.content,
      size: version.content.length,
      ...(version.createdAt ? { createdAt: version.createdAt } : {}),
      images: { create: [...deflated.images.keys()].map((hash) => ({ hash })) }
    }
  })
}

/** The images a version refers to, by hash. */
export async function versionImages(db: Db, versionId: string): Promise<Map<string, string>> {
  const rows = await db.versionImage.findMany({
    where: { versionId },
    select: { hash: true, blob: { select: { data: true } } }
  })
  return new Map(rows.map((row) => [row.hash, row.blob.data]))
}

/** A version's full content, images put back. */
export async function versionContent(
  db: Db,
  version: { id: string; content: string }
): Promise<string> {
  if (!version.content.includes(IMAGE_REF_PREFIX)) return version.content
  return inflateImages(version.content, await versionImages(db, version.id))
}

/** Deletes stored images no version refers to any more. */
export async function dropUnusedImages(db: Pick<Tx, 'imageBlob'>): Promise<number> {
  const { count } = await db.imageBlob.deleteMany({ where: { versions: { none: {} } } })
  return count
}

const SHARE_BATCH = 20

/**
 * Moves the images out of versions saved before they were shared, a few rows at a time. Each row
 * is rewritten in one update, so an interrupted pass leaves every version whole. Returns the
 * number of versions changed.
 */
export async function shareOldVersionImages(db: Db): Promise<number> {
  let changed = 0
  let cursor: string | null = null
  for (;;) {
    const rows: Array<{ id: string; content: string }> = await db.pageVersion.findMany({
      where: { content: { contains: 'data:image/' } },
      select: { id: true, content: true },
      orderBy: { id: 'asc' },
      take: SHARE_BATCH,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {})
    })
    if (rows.length === 0) break
    for (const row of rows) {
      const deflated = deflateImages(row.content)
      if (deflated.images.size === 0) continue
      await saveBlobs(db, deflated.images)
      await db.pageVersion.update({
        where: { id: row.id },
        data: {
          content: deflated.content,
          images: {
            connectOrCreate: [...deflated.images.keys()].map((hash) => ({
              where: { versionId_hash: { versionId: row.id, hash } },
              create: { hash }
            }))
          }
        }
      })
      changed += 1
    }
    cursor = rows[rows.length - 1].id
  }
  return changed
}
