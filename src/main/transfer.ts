import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join, posix } from 'node:path'
import { dialog, BrowserWindow } from 'electron'
import { docToMarkdown, markdownToDoc } from '../shared/markdown-transfer'
import type { PageType } from '../shared/api'
import { exportedType, extensionForType } from '../shared/page-types'
import type { IconColorId, IconName } from '../shared/icons'
import { parseBackup, parseManifest, type Backup, type Manifest } from './backup-schema'
import { getPrisma, withTransaction } from './db'
import { relinkPages, remapPageIds } from './page-links'
import { KEEP_RUNS, versionsToPrune } from './page-rules'
import { allSecretValues, redactStoredRun } from './run-secrets'
import { inflateImages, insertVersion } from './version-store'
import {
  assertInside,
  isMissingFile,
  MAX_IMPORT_BYTES,
  MAX_PAGE_FILE_BYTES,
  readTextFile,
  resolveInside,
  safeSegment
} from './safe-path'

const IMPORT_TIMEOUT_MS = 120_000

function fileBody(
  type: PageType,
  content: string,
  pageTitle: (pageId: string) => string | undefined
): string {
  if (type === 'markdown') return docToMarkdown(content, { pageTitle })
  return content
}

function parseBody(type: PageType, raw: string): string {
  if (type === 'markdown') return markdownToDoc(raw)
  return raw
}

function uniquePath(used: Set<string>, dir: string, base: string, ext: string): string {
  let name = `${base}${ext}`
  let path = dir ? `${dir}/${name}` : name
  let n = 2
  while (used.has(path.toLowerCase())) {
    name = `${base}-${n}${ext}`
    path = dir ? `${dir}/${name}` : name
    n += 1
  }
  used.add(path.toLowerCase())
  return path
}

/** The title an export without titles implies: the file name without its last extension. */
export function titleFromPath(path: string): string {
  return posix.basename(path, posix.extname(path)).trim() || 'Untitled'
}

async function pickDirectory(title: string): Promise<string | null> {
  const parent = BrowserWindow.getFocusedWindow()
  const picked = parent
    ? await dialog.showOpenDialog(parent, {
        title,
        properties: ['openDirectory', 'createDirectory']
      })
    : await dialog.showOpenDialog({ title, properties: ['openDirectory', 'createDirectory'] })
  if (picked.canceled || !picked.filePaths[0]) return null
  return picked.filePaths[0]
}

export async function exportSpace(spaceId: string): Promise<string | null> {
  const destRoot = await pickDirectory('Export space')
  if (!destRoot) return null
  return exportSpaceTo(spaceId, destRoot)
}

/** Writes a space as files plus `paper.json` into a new folder under `destRoot`. */
export async function exportSpaceTo(spaceId: string, destRoot: string): Promise<string> {
  const space = await getPrisma().space.findUniqueOrThrow({
    where: { id: spaceId },
    include: { folders: true, pages: true, secrets: true }
  })

  const folderById = new Map(space.folders.map((folder) => [folder.id, folder]))
  const titleById = new Map(space.pages.map((page) => [page.id, page.title]))
  const pageTitle = (id: string): string | undefined => titleById.get(id)
  const folderPath = new Map<string, string>()
  const used = new Set<string>()

  const folderName = (id: string): string => {
    if (folderPath.has(id)) return folderPath.get(id)!
    const folder = folderById.get(id)
    if (!folder) return ''
    const parent = folder.parentId ? folderName(folder.parentId) : ''
    const path = uniquePath(used, parent, safeSegment(folder.name), '')
    folderPath.set(id, path)
    return path
  }

  for (const folder of space.folders) folderName(folder.id)

  const root = join(destRoot, safeSegment(space.name))
  assertInside(destRoot, root)
  const target = (path: string): string => {
    const abs = join(root, ...path.split('/'))
    assertInside(root, abs)
    return abs
  }
  await mkdir(root, { recursive: true })

  const manifest: Manifest = {
    version: 1,
    space: {
      name: space.name,
      icon: space.icon as IconName,
      iconColor: space.iconColor as IconColorId
    },
    folders: space.folders.map((folder) => ({
      path: folderPath.get(folder.id) ?? safeSegment(folder.name),
      name: folder.name,
      icon: folder.icon as IconName,
      iconColor: folder.iconColor as IconColorId,
      sortOrder: folder.sortOrder
    })),
    pages: [],
    secretKeys: space.secrets.map((secret) => secret.key)
  }

  for (const folder of manifest.folders) {
    await mkdir(target(folder.path), { recursive: true })
  }

  for (const page of space.pages) {
    // Archived and trashed pages stay behind, and do not take a file name.
    if (page.archived || page.deletedAt) continue
    const dir = page.folderId ? (folderPath.get(page.folderId) ?? '') : ''
    // An unknown type is written as Markdown, matching its `.md` file.
    const type = exportedType(page.type)
    const path = uniquePath(used, dir, safeSegment(page.title), extensionForType(type))
    const abs = target(path)
    await mkdir(dirname(abs), { recursive: true })
    await writeFile(abs, fileBody(type, page.content, pageTitle), 'utf8')
    manifest.pages.push({
      id: page.id,
      path,
      title: page.title,
      type,
      icon: page.icon as IconName,
      iconColor: page.iconColor as IconColorId,
      description: page.description,
      sortOrder: page.sortOrder
    })
  }

  await writeFile(target('paper.json'), JSON.stringify(manifest, null, 2), 'utf8')
  return root
}

export async function importSpace(): Promise<string | null> {
  const source = await pickDirectory('Import space')
  if (!source) return null
  return importSpaceFrom(source)
}

function missingFilesMessage(paths: string[]): string {
  if (paths.length === 1) {
    return `"${paths[0]}" is missing from this export, so nothing was imported.`
  }
  const shown = paths.slice(0, 5).map((path) => `"${path}"`)
  const more = paths.length > shown.length ? `, and ${paths.length - shown.length} more` : ''
  return `${paths.length} files are missing from this export (${shown.join(', ')}${more}), so nothing was imported.`
}

/** Imports a space export folder as a new space: every file is read first, then one transaction. */
export async function importSpaceFrom(source: string): Promise<string> {
  let raw: string
  try {
    raw = await readTextFile(await resolveInside(source, 'paper.json'), MAX_PAGE_FILE_BYTES)
  } catch (cause) {
    if (isMissingFile(cause)) {
      throw new Error('This folder is not a Paper export (missing paper.json).')
    }
    throw cause
  }
  const warnings: string[] = []
  const manifest = parseManifest(raw, warnings)
  for (const warning of warnings) console.warn(`[import space] ${warning}`)

  const bodies = new Map<string, string>()
  const missing: string[] = []
  let total = raw.length
  for (const item of manifest.pages) {
    if (bodies.has(item.path)) continue
    const abs = await resolveInside(source, item.path)
    try {
      const body = await readTextFile(abs, MAX_PAGE_FILE_BYTES)
      total += body.length
      if (total > MAX_IMPORT_BYTES) {
        throw new Error('This export is too large to import (over 256 MB of files).')
      }
      bodies.set(item.path, body)
    } catch (cause) {
      if (!isMissingFile(cause)) throw cause
      missing.push(item.path)
    }
  }
  if (missing.length > 0) throw new Error(missingFilesMessage(missing))

  return withTransaction(
    async (tx) => {
      const space = await tx.space.create({
        data: {
          name: manifest.space.name,
          icon: manifest.space.icon,
          iconColor: manifest.space.iconColor
        }
      })

      const folderIds = new Map<string, string>()
      const sortedFolders = [...manifest.folders].sort(
        (a, b) => a.path.split('/').length - b.path.split('/').length
      )
      for (const folder of sortedFolders) {
        const parts = folder.path.split('/').filter(Boolean)
        const parentPath = parts.slice(0, -1).join('/')
        const created = await tx.folder.create({
          data: {
            name: folder.name ?? parts[parts.length - 1] ?? folder.path,
            icon: folder.icon,
            iconColor: folder.iconColor,
            sortOrder: folder.sortOrder ?? 0,
            spaceId: space.id,
            parentId: parentPath ? (folderIds.get(parentPath) ?? null) : null
          }
        })
        folderIds.set(parts.join('/'), created.id)
      }

      const pageIds = new Map<string, string>()
      const created: Array<{ id: string; type: string; content: string; description: string }> = []
      for (const item of manifest.pages) {
        const dir = posix.dirname(item.path)
        const page = await tx.page.create({
          data: {
            title: item.title ?? titleFromPath(item.path),
            type: item.type,
            content: parseBody(item.type, bodies.get(item.path) ?? ''),
            description: item.description,
            icon: item.icon,
            iconColor: item.iconColor,
            sortOrder: item.sortOrder ?? 0,
            spaceId: space.id,
            folderId: dir && dir !== '.' ? (folderIds.get(dir) ?? null) : null
          }
        })
        pageIds.set(item.id, page.id)
        created.push(page)
      }
      await relinkPages(tx, created, pageIds)
      return space.id
    },
    { timeout: IMPORT_TIMEOUT_MS }
  )
}

export async function exportBackup(): Promise<string | null> {
  const destRoot = await pickDirectory('Export Paper backup')
  if (!destRoot) return null
  return exportBackupTo(destRoot)
}

/** Writes every space to `paper-backup.json` in `destRoot`. Secret values are never written. */
export async function exportBackupTo(destRoot: string): Promise<string> {
  const spaces = await getPrisma().space.findMany({
    include: {
      secrets: true,
      folders: true,
      pages: { include: { versions: true, runs: true } }
    },
    orderBy: { createdAt: 'asc' }
  })
  // Runs stored by Paper 0.1.8 and older were not redacted; mask every space's secrets.
  const secrets = allSecretValues(spaces)
  const images = await getPrisma().imageBlob.findMany({
    where: { versions: { some: {} } },
    select: { hash: true, data: true }
  })
  const backup: Backup = {
    version: 1,
    exportedAt: new Date().toISOString(),
    images: Object.fromEntries(images.map((image) => [image.hash, image.data])),
    spaces: spaces.map((space) => ({
      name: space.name,
      icon: space.icon as IconName,
      iconColor: space.iconColor as IconColorId,
      secretsExposed: space.secretsExposed,
      secretKeys: space.secrets.map((secret) => secret.key),
      folders: space.folders.map((folder) => ({
        id: folder.id,
        parentId: folder.parentId,
        name: folder.name,
        icon: folder.icon as IconName,
        iconColor: folder.iconColor as IconColorId,
        sortOrder: folder.sortOrder
      })),
      pages: space.pages.map((page) => ({
        id: page.id,
        folderId: page.folderId,
        title: page.title,
        // Kept as stored, even when unknown; import turns unknown types into Markdown.
        type: page.type as PageType,
        content: page.content,
        description: page.description,
        icon: page.icon as IconName,
        iconColor: page.iconColor as IconColorId,
        sortOrder: page.sortOrder,
        archived: page.archived,
        deletedAt: page.deletedAt ? page.deletedAt.toISOString() : null,
        locked: page.locked,
        spellcheck: page.spellcheck,
        versions: page.versions.map((version) => ({
          title: version.title,
          content: version.content,
          description: version.description,
          createdAt: version.createdAt.toISOString()
        })),
        runs: page.runs.map((stored) => {
          const run = redactStoredRun(stored, secrets)
          return {
            language: run.language,
            source: run.source,
            logs: run.logs,
            result: run.result,
            error: run.error,
            inputs: run.inputs,
            createdAt: run.createdAt.toISOString()
          }
        })
      }))
    }))
  }
  const dest = join(destRoot, 'paper-backup.json')
  await writeFile(dest, JSON.stringify(backup, null, 2), 'utf8')
  return dest
}

export async function importBackup(): Promise<number | null> {
  const parent = BrowserWindow.getFocusedWindow()
  const options = {
    title: 'Import Paper backup',
    properties: ['openFile' as const],
    filters: [{ name: 'Paper backup', extensions: ['json'] }]
  }
  const picked = parent
    ? await dialog.showOpenDialog(parent, options)
    : await dialog.showOpenDialog(options)
  const filePath = picked.filePaths[0]
  if (picked.canceled || !filePath) return null
  return importBackupFrom(filePath)
}

type BackupPage = Backup['spaces'][number]['pages'][number]

/** Restores every space in a backup file as new spaces, all or nothing. Returns how many. */
export async function importBackupFrom(filePath: string): Promise<number> {
  const raw = await readTextFile(filePath, MAX_IMPORT_BYTES)
  let json: unknown
  try {
    json = JSON.parse(raw)
  } catch {
    throw new Error('Unsupported or damaged Paper backup: not JSON.')
  }
  const warnings: string[] = []
  const backup = parseBackup(json, warnings)
  for (const warning of warnings) console.warn(`[import backup] ${warning}`)

  return withTransaction(
    async (tx) => {
      // One map for the whole backup, so links across spaces follow their pages.
      const pageIds = new Map<string, string>()
      const created: Array<{ id: string; page: BackupPage }> = []
      for (const item of backup.spaces) {
        const space = await tx.space.create({
          data: {
            name: item.name,
            icon: item.icon,
            iconColor: item.iconColor,
            // Never trust a backup to grant scripts access to secrets; the user opts in again.
            secretsExposed: false
          }
        })
        const folderIds = new Map<string, string>()
        let remaining = [...item.folders]
        while (remaining.length > 0) {
          const next = remaining.filter(
            (folder) => !folder.parentId || folderIds.has(folder.parentId)
          )
          if (next.length === 0) break
          for (const folder of next) {
            const row = await tx.folder.create({
              data: {
                name: folder.name,
                icon: folder.icon,
                iconColor: folder.iconColor,
                sortOrder: folder.sortOrder,
                spaceId: space.id,
                parentId: folder.parentId ? (folderIds.get(folder.parentId) ?? null) : null
              }
            })
            folderIds.set(folder.id, row.id)
          }
          remaining = remaining.filter((folder) => !folderIds.has(folder.id))
        }
        for (const page of item.pages) {
          const row = await tx.page.create({
            data: {
              title: page.title,
              type: page.type,
              content: page.content,
              description: page.description,
              icon: page.icon,
              iconColor: page.iconColor,
              sortOrder: page.sortOrder,
              archived: page.archived,
              deletedAt: page.deletedAt ? new Date(page.deletedAt) : null,
              locked: page.locked,
              spellcheck: page.spellcheck,
              spaceId: space.id,
              folderId: page.folderId ? (folderIds.get(page.folderId) ?? null) : null
            }
          })
          pageIds.set(page.id, row.id)
          created.push({ id: row.id, page })
        }
      }

      const now = new Date()
      const images = new Map(Object.entries(backup.images ?? {}))
      for (const { id, page } of created) {
        const markdown = page.type === 'markdown'
        const content = markdown ? remapPageIds(page.content, pageIds) : page.content
        const description = remapPageIds(page.description, pageIds)
        if (content !== page.content || description !== page.description) {
          await tx.page.update({ where: { id }, data: { content, description } })
        }
        const versions = page.versions.map((version, index) => ({
          ...version,
          id: String(index),
          createdAt: new Date(version.createdAt)
        }))
        const dropped = new Set(versionsToPrune(versions, now))
        for (const version of versions) {
          if (dropped.has(version.id)) continue
          const content = inflateImages(version.content, images)
          await insertVersion(tx, {
            pageId: id,
            title: version.title,
            content: markdown ? remapPageIds(content, pageIds) : content,
            description: remapPageIds(version.description, pageIds),
            createdAt: version.createdAt
          })
        }
        const runs = [...page.runs]
          .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
          .slice(0, KEEP_RUNS)
        for (const run of runs) {
          await tx.runRecord.create({
            data: {
              pageId: id,
              language: run.language,
              source: run.source,
              logs: run.logs,
              result: run.result,
              error: run.error,
              inputs: run.inputs,
              createdAt: new Date(run.createdAt)
            }
          })
        }
      }
      return backup.spaces.length
    },
    { timeout: IMPORT_TIMEOUT_MS }
  )
}
