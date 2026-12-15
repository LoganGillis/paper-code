import { basename } from 'node:path'
import { app, BrowserWindow, dialog, type OpenDialogOptions } from 'electron'
import { z } from 'zod'
import { transform } from 'sucrase'
import { is } from '@electron-toolkit/utils'
import { getDatabasePath, getPrisma, withTransaction, type Tx } from './db'
import type { Folder as FolderRecord, Page as PageRecord } from '../generated/prisma/client'
import { didSeedThisLaunch } from './seed'
import { checkForUpdates, getUpdateStatus, quitAndInstall } from './updates'
import { executeSnippetAsync } from './run-pool'
import {
  NO_HOME,
  checkedSaves,
  failedRunSaves,
  guideSaveLogs,
  withSaves,
  writeRunSaves,
  type SaveHome
} from './run-saves'
import type { RunReply, RunSave } from '../shared/run-limits'
import { redactRunResult } from '../shared/redact'
import { exportBackup, exportSpace, importBackup, importSpace } from './transfer'
import { isSecretEncryptionAvailable, sealSecret } from './secrets'
import { relinkPages } from './page-links'
import { allSecretValues, buildRunSecrets, explainLockedSecrets, redactAll } from './run-secrets'
import { MAX_PAGE_FILE_BYTES, readTextFile } from './safe-path'
import { exportPage, pickImportFiles } from './page-files'
import { PAGE_FORMAT_IDS } from '../shared/page-formats'
import {
  defaultColorForPage,
  defaultIconForPage,
  ICON_COLOR_IDS,
  ICON_NAMES,
  normalizeColor,
  normalizeIcon
} from '../shared/icons'
import type {
  AppApi,
  FolderNode,
  Page,
  PageSummary,
  PageType,
  PageVersionInfo,
  RunRecord,
  RunResult,
  Space,
  SpaceTree,
  UnsavedPage
} from '../shared/api'
import { buildGuideDataPages, isGuideDataPageId, isGuidePageId } from '../shared/guide-data'
import { PAGE_TYPE_IDS, PAGE_TYPES } from '../shared/page-types'
import { convertPageContent } from '../shared/page-convert'
import {
  assertEditable,
  assertFolderInSpace,
  assertNotLocked,
  assertTypeChange,
  assertFolderMove,
  folderSubtree,
  KEEP_RUNS,
  shouldSnapshot,
  trashFolderTree,
  uniqueTitle,
  VERSION_GAP_MS,
  versionsToList,
  versionsToPrune
} from './page-rules'
import { deflateImages, dropUnusedImages, insertVersion, versionContent } from './version-store'
import { lockedInFolderMessage, lockedInSpaceMessage } from '../shared/locks'
import {
  placeFolder,
  placePage,
  restoreFolderTree,
  snapshotFolderTree,
  trashedFolderInput
} from './tree-undo'

const idInput = z.object({ id: z.string().min(1) })
const placeId = z.string().min(1).nullable().optional()
const pageTypes = PAGE_TYPE_IDS
const iconName = z.enum(ICON_NAMES)
const iconColor = z.enum(ICON_COLOR_IDS)

function serializeSpace(space: {
  id: string
  name: string
  icon: string
  iconColor: string
  secretsExposed: boolean
  createdAt: Date
  updatedAt: Date
}): Space {
  return {
    id: space.id,
    name: space.name,
    icon: normalizeIcon(space.icon, 'BookOpen'),
    iconColor: normalizeColor(space.iconColor),
    secretsExposed: space.secretsExposed,
    createdAt: space.createdAt.toISOString(),
    updatedAt: space.updatedAt.toISOString()
  }
}

function serializePageSummary(page: {
  id: string
  title: string
  type: string
  folderId: string | null
  sortOrder: number
  archived?: boolean
  deletedAt?: Date | null
  locked?: boolean
  spellcheck?: boolean
  icon: string
  iconColor: string
  updatedAt: Date
}): PageSummary {
  const type = page.type as PageType
  return {
    id: page.id,
    title: page.title,
    type,
    folderId: page.folderId,
    sortOrder: page.sortOrder,
    archived: Boolean(page.archived),
    deletedAt: page.deletedAt ? page.deletedAt.toISOString() : null,
    locked: Boolean(page.locked),
    spellcheck: page.spellcheck !== false,
    icon: normalizeIcon(page.icon, defaultIconForPage(type)),
    iconColor: normalizeColor(page.iconColor, defaultColorForPage(type)),
    updatedAt: page.updatedAt.toISOString()
  }
}

function serializePage(page: {
  id: string
  title: string
  type: string
  content: string
  description: string
  folderId: string | null
  spaceId: string
  sortOrder: number
  archived?: boolean
  deletedAt?: Date | null
  locked?: boolean
  spellcheck?: boolean
  icon: string
  iconColor: string
  createdAt: Date
  updatedAt: Date
}): Page {
  return {
    ...serializePageSummary(page),
    spaceId: page.spaceId,
    content: page.content,
    description: page.description,
    createdAt: page.createdAt.toISOString(),
    updatedAt: page.updatedAt.toISOString()
  }
}

function serializeFolder(folder: {
  id: string
  name: string
  parentId: string | null
  sortOrder: number
  icon: string
  iconColor: string
}): FolderNode {
  return {
    id: folder.id,
    name: folder.name,
    parentId: folder.parentId,
    sortOrder: folder.sortOrder,
    icon: normalizeIcon(folder.icon, 'Folder'),
    iconColor: normalizeColor(folder.iconColor),
    folders: [],
    pages: []
  }
}

async function buildTree(spaceId: string): Promise<SpaceTree> {
  const prisma = getPrisma()
  const space = await prisma.space.findUniqueOrThrow({ where: { id: spaceId } })
  const folders = await prisma.folder.findMany({
    where: { spaceId },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }]
  })
  const pages = await prisma.page.findMany({
    where: { spaceId },
    orderBy: [{ sortOrder: 'asc' }, { title: 'asc' }]
  })
  const live = pages.filter((page) => !page.archived && !page.deletedAt)
  const archived = pages.filter((page) => page.archived && !page.deletedAt)
  const trashed = pages.filter((page) => Boolean(page.deletedAt))

  const folderNodes = new Map<string, FolderNode>()
  for (const folder of folders) {
    folderNodes.set(folder.id, serializeFolder(folder))
  }

  for (const page of live) {
    const summary = serializePageSummary(page)
    if (page.folderId && folderNodes.has(page.folderId)) {
      folderNodes.get(page.folderId)!.pages.push(summary)
    }
  }

  const roots: FolderNode[] = []
  for (const folder of folders) {
    const node = folderNodes.get(folder.id)!
    if (folder.parentId && folderNodes.has(folder.parentId)) {
      folderNodes.get(folder.parentId)!.folders.push(node)
    } else {
      roots.push(node)
    }
  }

  return {
    space: serializeSpace(space),
    folders: roots,
    pages: live.filter((page) => !page.folderId).map(serializePageSummary),
    archivedPages: archived.map(serializePageSummary),
    trashedPages: trashed.map(serializePageSummary)
  }
}

function copyName(name: string): string {
  return `${name} copy`
}

type PageRow = {
  id: string
  title: string
  type: string
  content: string
  description: string
  icon: string
  iconColor: string
  sortOrder: number
  archived: boolean
  spellcheck: boolean
}

/** A copy keeps the page's text, look, and archived state, but starts unlocked. */
function copyPageData(
  page: PageRow,
  spaceId: string,
  folderId: string | null
): Omit<PageRow, 'id'> & { spaceId: string; folderId: string | null } {
  return {
    title: page.title,
    type: page.type,
    content: page.content,
    description: page.description,
    icon: page.icon,
    iconColor: page.iconColor,
    sortOrder: page.sortOrder,
    archived: page.archived,
    spellcheck: page.spellcheck,
    spaceId,
    folderId
  }
}

/** Copies a folder, its subfolders, and their pages outside the trash. Fills `ids` and `copies`. */
async function duplicateFolderTree(
  tx: Tx,
  folderId: string,
  parentId: string | null,
  rename: boolean,
  ids: Map<string, string>,
  copies: PageRow[]
): Promise<FolderNode> {
  const folder = await tx.folder.findUniqueOrThrow({
    where: { id: folderId },
    include: { children: true, pages: { where: { deletedAt: null } } }
  })
  const created = await tx.folder.create({
    data: {
      name: rename ? copyName(folder.name) : folder.name,
      icon: folder.icon,
      iconColor: folder.iconColor,
      sortOrder: folder.sortOrder,
      spaceId: folder.spaceId,
      parentId
    }
  })

  for (const page of folder.pages) {
    const copy = await tx.page.create({ data: copyPageData(page, folder.spaceId, created.id) })
    ids.set(page.id, copy.id)
    copies.push(copy)
  }

  for (const child of folder.children) {
    await duplicateFolderTree(tx, child.id, created.id, false, ids, copies)
  }

  return serializeFolder(created)
}

/** Deletes rows by id a few hundred at a time, under SQLite's bound-variable limit. */
async function deleteByIds(
  ids: string[],
  remove: (chunk: string[]) => Promise<unknown>
): Promise<void> {
  for (let start = 0; start < ids.length; start += 500) {
    await remove(ids.slice(start, start + 500))
  }
}

function isUniqueConstraint(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code: unknown }).code === 'P2002'
  )
}

/** The page, or a short error the sidebar can show when it was deleted for good. */
async function pageOrGone(tx: Tx, id: string): Promise<PageRecord> {
  const page = await tx.page.findUnique({ where: { id } })
  if (!page) throw new Error('That page no longer exists.')
  return page
}

async function folderOrGone(tx: Tx, id: string): Promise<FolderRecord> {
  const folder = await tx.folder.findUnique({ where: { id } })
  if (!folder) throw new Error('That folder no longer exists.')
  return folder
}

function serializeSecret(secret: { id: string; key: string; spaceId: string; updatedAt: Date }): {
  id: string
  key: string
  spaceId: string
  updatedAt: string
} {
  return {
    id: secret.id,
    key: secret.key,
    spaceId: secret.spaceId,
    updatedAt: secret.updatedAt.toISOString()
  }
}

function serializeVersionInfo(row: {
  id: string
  pageId: string
  title: string
  size: number
  createdAt: Date
}): PageVersionInfo {
  return {
    id: row.id,
    pageId: row.pageId,
    title: row.title,
    size: row.size,
    createdAt: row.createdAt.toISOString()
  }
}

function serializeRun(row: {
  id: string
  pageId: string
  language: string
  source: string
  logs: string
  result: string | null
  error: string | null
  inputs: string
  createdAt: Date
}): RunRecord {
  let logs: RunRecord['logs'] = []
  try {
    logs = JSON.parse(row.logs) as RunRecord['logs']
  } catch {
    logs = []
  }
  return {
    id: row.id,
    pageId: row.pageId,
    language: row.language === 'typescript' ? 'typescript' : 'javascript',
    source: row.source,
    logs,
    result: row.result ?? undefined,
    error: row.error ?? undefined,
    inputs: row.inputs,
    createdAt: row.createdAt.toISOString()
  }
}

/**
 * Saves the page as a version unless {@link shouldSnapshot} says otherwise, then thins the page's
 * history. Returns the newest version.
 */
async function snapshotPage(
  tx: Tx,
  page: { id: string; title: string; content: string; description: string },
  force = false
): Promise<{ id: string; pageId: string; title: string; size: number; createdAt: Date }> {
  const now = new Date()
  const last = await tx.pageVersion.findFirst({
    where: { pageId: page.id },
    orderBy: { createdAt: 'desc' }
  })
  // Too soon for an autosave whatever changed: skip hashing the page's images.
  if (last && !force && now.getTime() - last.createdAt.getTime() < VERSION_GAP_MS) return last
  const deflated = deflateImages(page.content)
  if (last && !shouldSnapshot(last, { ...page, content: deflated.content }, force, now)) {
    return last
  }
  const created = await insertVersion(
    tx,
    { pageId: page.id, title: page.title, description: page.description, content: page.content },
    deflated
  )
  const history = await tx.pageVersion.findMany({
    where: { pageId: page.id },
    select: { id: true, createdAt: true }
  })
  const stale = versionsToPrune(history, now)
  await deleteByIds(stale, (chunk) => tx.pageVersion.deleteMany({ where: { id: { in: chunk } } }))
  if (stale.length > 0) await dropUnusedImages(tx)
  return created
}

/** Keeps the newest {@link KEEP_RUNS} runs of a page. */
async function pruneRuns(tx: Tx, pageId: string): Promise<void> {
  const stale = await tx.runRecord.findMany({
    where: { pageId },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    skip: KEEP_RUNS,
    select: { id: true }
  })
  await deleteByIds(
    stale.map((run) => run.id),
    (chunk) => tx.runRecord.deleteMany({ where: { id: { in: chunk } } })
  )
}

/**
 * Writes the pages a run saved, in one transaction after the run, and adds what happened to the
 * result. Nothing is written when the run failed or ran from the Guide (`home` of 'guide').
 */
async function saveRunPages(
  result: RunResult,
  pending: { saves: RunSave[]; unsaved: UnsavedPage[] },
  home: SaveHome | 'guide' | null
): Promise<RunResult> {
  const { saves, unsaved } = pending
  if (saves.length === 0) return withSaves(result, [], unsaved)
  if (result.error !== undefined)
    return withSaves(result, [], [...failedRunSaves(saves), ...unsaved])
  if (home === 'guide') {
    return withSaves({ ...result, logs: [...result.logs, ...guideSaveLogs(saves)] }, [], unsaved)
  }
  if (!home) {
    return withSaves(
      result,
      [],
      [
        ...saves.map((save) => ({ title: save.title, type: save.type, reason: NO_HOME })),
        ...unsaved
      ]
    )
  }
  const written = await withTransaction((tx) => writeRunSaves(tx, home, saves, snapshotPage))
  return withSaves(result, written.saved, [...written.unsaved, ...unsaved])
}

/** Pages with a run in flight, so a second run of the same script is refused. */
const runningScripts = new Set<string>()

export const procedures: AppApi = {
  app: {
    getConfig: async () => {
      return {
        name: app.getName(),
        version: app.getVersion(),
        isDev: is.dev,
        databasePath: is.dev ? 'prisma/dev.db' : getDatabasePath(),
        seededThisLaunch: didSeedThisLaunch()
      }
    },
    getUpdateStatus: async () => getUpdateStatus(),
    checkForUpdates: async () => {
      checkForUpdates()
      return getUpdateStatus()
    },
    quitAndInstall: async () => {
      quitAndInstall()
    },
    addToDictionary: async (input) => {
      const data = z.object({ word: z.string().trim().min(1) }).parse(input)
      const win = BrowserWindow.getFocusedWindow()
      win?.webContents.session.addWordToSpellCheckerDictionary(data.word)
    },
    pickCsv: async () => {
      const options: OpenDialogOptions = {
        title: 'Open CSV or JSON',
        properties: ['openFile'],
        filters: [
          { name: 'CSV or JSON', extensions: ['csv', 'tsv', 'txt', 'json'] },
          { name: 'CSV', extensions: ['csv', 'tsv', 'txt'] },
          { name: 'JSON', extensions: ['json'] }
        ]
      }
      const parent = BrowserWindow.getFocusedWindow()
      const picked = parent
        ? await dialog.showOpenDialog(parent, options)
        : await dialog.showOpenDialog(options)
      const filePath = picked.filePaths[0]
      if (picked.canceled || !filePath) return null
      return {
        name: basename(filePath).replace(/\.(csv|tsv|txt|json)$/i, ''),
        content: await readTextFile(filePath, MAX_PAGE_FILE_BYTES),
        type: /\.json$/i.test(filePath) ? ('json' as const) : ('csv' as const)
      }
    },
    pickFiles: async () => pickImportFiles(),
    exportPage: async (input) => {
      const data = z
        .object({ id: z.string().min(1), format: z.enum(PAGE_FORMAT_IDS).optional() })
        .parse(input)
      return exportPage(data.id, data.format)
    }
  },
  spaces: {
    list: async () => {
      const spaces = await getPrisma().space.findMany({
        orderBy: { createdAt: 'asc' }
      })
      return spaces.map(serializeSpace)
    },
    create: async (input) => {
      const data = z
        .object({
          name: z.string().trim().min(1).max(80),
          icon: iconName.optional(),
          iconColor: iconColor.optional()
        })
        .parse(input)
      const space = await getPrisma().space.create({
        data: {
          name: data.name,
          icon: data.icon ?? 'BookOpen',
          iconColor: data.iconColor ?? 'slate'
        }
      })
      return serializeSpace(space)
    },
    update: async (input) => {
      const data = z
        .object({
          id: z.string().min(1),
          name: z.string().trim().min(1).max(80).optional(),
          icon: iconName.optional(),
          iconColor: iconColor.optional(),
          secretsExposed: z.boolean().optional()
        })
        .parse(input)
      const space = await getPrisma().space.update({
        where: { id: data.id },
        data: {
          ...(data.name !== undefined ? { name: data.name } : {}),
          ...(data.icon !== undefined ? { icon: data.icon } : {}),
          ...(data.iconColor !== undefined ? { iconColor: data.iconColor } : {}),
          ...(data.secretsExposed !== undefined ? { secretsExposed: data.secretsExposed } : {})
        }
      })
      return serializeSpace(space)
    },
    delete: async (input) => {
      const data = idInput.parse(input)
      await withTransaction(async (tx) => {
        const space = await tx.space.findUniqueOrThrow({ where: { id: data.id } })
        const locked = await tx.page.findFirst({
          // Trash included: locked pages are never purged, so they never go with a space either.
          where: { spaceId: space.id, locked: true },
          select: { title: true }
        })
        if (locked) throw new Error(lockedInSpaceMessage(space.name, locked.title))
        await tx.space.delete({ where: { id: space.id } })
      })
    },
    duplicate: async (input) => {
      const data = idInput.parse(input)
      const copy = await withTransaction(async (tx) => {
        const source = await tx.space.findUniqueOrThrow({
          where: { id: data.id },
          include: {
            folders: true,
            pages: { where: { deletedAt: null } },
            secrets: true
          }
        })
        const copy = await tx.space.create({
          data: {
            name: copyName(source.name),
            icon: source.icon,
            iconColor: source.iconColor,
            secretsExposed: source.secretsExposed
          }
        })

        const folderIds = new Map<string, string>()
        const known = new Set(source.folders.map((folder) => folder.id))
        const walk = async (
          folder: (typeof source.folders)[number],
          parentId: string | null
        ): Promise<void> => {
          const created = await tx.folder.create({
            data: {
              name: folder.name,
              icon: folder.icon,
              iconColor: folder.iconColor,
              sortOrder: folder.sortOrder,
              spaceId: copy.id,
              parentId
            }
          })
          folderIds.set(folder.id, created.id)
          for (const child of source.folders.filter((item) => item.parentId === folder.id)) {
            await walk(child, created.id)
          }
        }
        for (const root of source.folders) {
          if (!root.parentId || !known.has(root.parentId)) await walk(root, null)
        }

        const pageIds = new Map<string, string>()
        const copies: PageRow[] = []
        for (const page of source.pages) {
          const folderId = page.folderId ? (folderIds.get(page.folderId) ?? null) : null
          const created = await tx.page.create({ data: copyPageData(page, copy.id, folderId) })
          pageIds.set(page.id, created.id)
          copies.push(created)
        }
        await relinkPages(tx, copies, pageIds)

        for (const secret of source.secrets) {
          await tx.secret.create({
            data: {
              spaceId: copy.id,
              key: secret.key,
              valueEnc: secret.valueEnc
            }
          })
        }
        return copy
      })
      return serializeSpace(copy)
    },
    getTree: async (input) => {
      const data = idInput.parse(input)
      return buildTree(data.id)
    },
    exportToFolder: async (input) => {
      const data = idInput.parse(input)
      return exportSpace(data.id)
    },
    importFromFolder: async () => {
      const id = await importSpace()
      if (!id) return null
      const space = await getPrisma().space.findUniqueOrThrow({ where: { id } })
      return serializeSpace(space)
    },
    exportBackup: async () => exportBackup(),
    importBackup: async () => importBackup()
  },
  folders: {
    create: async (input) => {
      const data = z
        .object({
          spaceId: z.string().min(1),
          parentId: z.string().min(1).nullable().optional(),
          name: z.string().trim().min(1).max(80)
        })
        .parse(input)
      const folder = await withTransaction(async (tx) => {
        const space = await tx.space.findUniqueOrThrow({ where: { id: data.spaceId } })
        const parent = data.parentId
          ? await tx.folder.findUnique({ where: { id: data.parentId } })
          : null
        if (data.parentId) assertFolderInSpace(parent, space.id, 'folder')
        return tx.folder.create({
          data: {
            name: data.name,
            spaceId: space.id,
            parentId: data.parentId ?? null,
            icon: 'Folder',
            iconColor: normalizeColor((parent ?? space).iconColor)
          }
        })
      })
      return serializeFolder(folder)
    },
    update: async (input) => {
      const data = z
        .object({
          id: z.string().min(1),
          name: z.string().trim().min(1).max(80).optional(),
          icon: iconName.optional(),
          iconColor: iconColor.optional()
        })
        .parse(input)
      const folder = await withTransaction(async (tx) => {
        await folderOrGone(tx, data.id)
        return tx.folder.update({
          where: { id: data.id },
          data: {
            ...(data.name !== undefined ? { name: data.name } : {}),
            ...(data.icon !== undefined ? { icon: data.icon } : {}),
            ...(data.iconColor !== undefined ? { iconColor: data.iconColor } : {})
          }
        })
      })
      return serializeFolder(folder)
    },
    delete: async (input) => {
      const data = idInput.parse(input)
      return withTransaction(async (tx) => {
        const removed = await snapshotFolderTree(tx, data.id)
        await trashFolderTree(tx, data.id, new Date())
        return removed
      })
    },
    restore: async (input) => {
      const data = trashedFolderInput.parse(input)
      return withTransaction((tx) => restoreFolderTree(tx, data))
    },
    duplicate: async (input) => {
      const data = z
        .object({ id: z.string().min(1), parentId: placeId, beforeId: placeId })
        .parse(input)
      return withTransaction(async (tx) => {
        const folder = await folderOrGone(tx, data.id)
        const placed = data.parentId !== undefined || data.beforeId !== undefined
        const parentId = data.parentId === undefined ? folder.parentId : data.parentId
        if (data.parentId) {
          const all = await tx.folder.findMany({ where: { spaceId: folder.spaceId } })
          assertFolderInSpace(
            await tx.folder.findUnique({ where: { id: data.parentId } }),
            folder.spaceId,
            'folder'
          )
          // The copy would be copied into itself, without end.
          if (folderSubtree(all, folder.id).includes(data.parentId)) {
            throw new Error('A folder cannot be copied into itself.')
          }
        }
        const ids = new Map<string, string>()
        const copies: PageRow[] = []
        const copy = await duplicateFolderTree(tx, folder.id, parentId, true, ids, copies)
        await relinkPages(tx, copies, ids)
        if (!placed) return copy
        await placeFolder(tx, { id: copy.id, spaceId: folder.spaceId }, parentId, data.beforeId)
        return serializeFolder(await tx.folder.findUniqueOrThrow({ where: { id: copy.id } }))
      })
    },
    move: async (input) => {
      const data = z
        .object({
          id: z.string().min(1),
          parentId: z.string().min(1).nullable().optional(),
          beforeId: z.string().min(1).nullable().optional()
        })
        .parse(input)
      // The lock check and the move share one transaction, so a page locked meanwhile still counts.
      await withTransaction(async (tx) => {
        const folder = await folderOrGone(tx, data.id)
        const parentId = data.parentId === undefined ? folder.parentId : data.parentId
        if (parentId !== folder.parentId) {
          const all = await assertFolderMove(tx, folder, parentId)
          const locked = await tx.page.findFirst({
            where: {
              folderId: { in: folderSubtree(all, folder.id) },
              locked: true,
              deletedAt: null
            },
            select: { title: true }
          })
          if (locked) throw new Error(lockedInFolderMessage(folder.name, locked.title, 'move'))
        }
        await placeFolder(tx, folder, parentId, data.beforeId)
      })
    }
  },
  pages: {
    get: async (input) => {
      const data = idInput.parse(input)
      if (isGuideDataPageId(data.id)) {
        const host =
          (await getPrisma().space.findFirst({ orderBy: { createdAt: 'asc' } }))?.id ?? ''
        const found = buildGuideDataPages(host).find((page) => page.id === data.id)
        if (found) return found
      }
      const page = await getPrisma().page.findUniqueOrThrow({ where: { id: data.id } })
      return serializePage(page)
    },
    create: async (input) => {
      const data = z
        .object({
          spaceId: z.string().min(1),
          folderId: z.string().min(1).nullable().optional(),
          type: z.enum(pageTypes),
          title: z.string().trim().min(1).max(120),
          content: z.string().optional()
        })
        .parse(input)

      const content =
        data.content ??
        (data.type === 'markdown'
          ? JSON.stringify({ type: 'doc', content: [{ type: 'paragraph' }] })
          : data.type === 'typescript'
            ? 'const value: string = "Hello, Paper"\nconsole.log(value)\n'
            : data.type === 'csv'
              ? 'column,value\n,'
              : data.type === 'json'
                ? '{\n  "hello": "Paper"\n}\n'
                : 'console.log("Hello, Paper")\n')

      const page = await withTransaction(async (tx) => {
        const space = await tx.space.findUniqueOrThrow({ where: { id: data.spaceId } })
        const folder = data.folderId
          ? await tx.folder.findUnique({ where: { id: data.folderId } })
          : null
        if (data.folderId) assertFolderInSpace(folder, space.id, 'page')
        const title =
          data.title === PAGE_TYPES[data.type].defaultTitle
            ? uniqueTitle(
                data.title,
                (
                  await tx.page.findMany({
                    where: { spaceId: space.id, deletedAt: null },
                    select: { title: true }
                  })
                ).map((row) => row.title)
              )
            : data.title
        return tx.page.create({
          data: {
            title,
            type: data.type,
            content,
            description: '',
            icon: defaultIconForPage(data.type),
            iconColor: normalizeColor((folder ?? space).iconColor, defaultColorForPage(data.type)),
            spaceId: space.id,
            folderId: data.folderId ?? null
          }
        })
      })
      return serializePage(page)
    },
    duplicate: async (input) => {
      const data = z
        .object({ id: z.string().min(1), folderId: placeId, beforeId: placeId })
        .parse(input)
      const copy = await withTransaction(async (tx) => {
        const page = await pageOrGone(tx, data.id)
        const placed = data.folderId !== undefined || data.beforeId !== undefined
        const folderId = data.folderId === undefined ? page.folderId : data.folderId
        if (data.folderId) {
          assertFolderInSpace(
            await tx.folder.findUnique({ where: { id: data.folderId } }),
            page.spaceId,
            'page'
          )
        }
        const copy = await tx.page.create({
          data: {
            title: copyName(page.title),
            type: page.type,
            content: page.content,
            description: page.description,
            icon: page.icon,
            iconColor: page.iconColor,
            sortOrder: page.sortOrder,
            spaceId: page.spaceId,
            folderId
          }
        })
        if (!placed) return copy
        await placePage(tx, copy, folderId, data.beforeId)
        return tx.page.findUniqueOrThrow({ where: { id: copy.id } })
      })
      return serializePage(copy)
    },
    convert: async (input) => {
      const data = z.object({ id: z.string().min(1), to: z.enum(pageTypes) }).parse(input)
      const page = await getPrisma().page.findUniqueOrThrow({ where: { id: data.id } })
      if (page.deletedAt) throw new Error('Restore this page before converting it.')
      const from = serializePage(page).type
      let content = convertPageContent(from, data.to, page.content)
      if (from === 'typescript' && data.to === 'javascript') {
        content = transform(page.content, {
          transforms: ['typescript'],
          disableESTransforms: true,
          keepUnusedImports: true
        }).code
      }
      // A different title: a script that imports the original by name must keep finding one page.
      const copy = await getPrisma().page.create({
        data: {
          title: uniqueTitle(
            copyName(page.title).slice(0, 117),
            (
              await getPrisma().page.findMany({
                where: { spaceId: page.spaceId, deletedAt: null },
                select: { title: true }
              })
            ).map((row) => row.title)
          ),
          type: data.to,
          content,
          description: page.description,
          icon: defaultIconForPage(data.to),
          iconColor: page.iconColor,
          sortOrder: page.sortOrder,
          spaceId: page.spaceId,
          folderId: page.folderId
        }
      })
      return serializePage(copy)
    },
    update: async (input) => {
      const data = z
        .object({
          id: z.string().min(1),
          title: z.string().trim().min(1).max(120).optional(),
          content: z.string().optional(),
          description: z.string().optional(),
          type: z.enum(pageTypes).optional(),
          archived: z.boolean().optional(),
          locked: z.boolean().optional(),
          spellcheck: z.boolean().optional(),
          icon: iconName.optional(),
          iconColor: iconColor.optional()
        })
        .parse(input)
      const page = await withTransaction(async (tx) => {
        const previous = await pageOrGone(tx, data.id)
        assertEditable(previous, data)
        if (data.type !== undefined) assertTypeChange(previous.type, data.type)
        if (
          data.content !== undefined &&
          data.content !== previous.content &&
          !previous.deletedAt
        ) {
          await snapshotPage(tx, previous)
        }
        return tx.page.update({
          where: { id: data.id },
          data: {
            ...(data.title !== undefined ? { title: data.title } : {}),
            ...(data.content !== undefined ? { content: data.content } : {}),
            ...(data.description !== undefined ? { description: data.description } : {}),
            ...(data.type !== undefined ? { type: data.type } : {}),
            ...(data.archived !== undefined ? { archived: data.archived } : {}),
            ...(data.locked !== undefined ? { locked: data.locked } : {}),
            ...(data.spellcheck !== undefined ? { spellcheck: data.spellcheck } : {}),
            ...(data.icon !== undefined ? { icon: data.icon } : {}),
            ...(data.iconColor !== undefined ? { iconColor: data.iconColor } : {})
          }
        })
      })
      return serializePage(page)
    },
    delete: async (input) => {
      const data = idInput.parse(input)
      await withTransaction(async (tx) => {
        assertNotLocked(await pageOrGone(tx, data.id), 'delete')
        await tx.page.update({
          where: { id: data.id },
          data: { deletedAt: new Date(), archived: false }
        })
      })
    },
    restore: async (input) => {
      const data = z
        .object({
          id: z.string().min(1),
          archived: z.boolean().optional(),
          updatedAt: z
            .string()
            .refine((value) => !Number.isNaN(Date.parse(value)), 'Invalid date')
            .optional()
        })
        .parse(input)
      const page = await withTransaction(async (tx) => {
        const previous = await pageOrGone(tx, data.id)
        assertNotLocked(previous, 'restore')
        const undoing = data.archived !== undefined || data.updatedAt !== undefined
        // An undo puts back what trashing changed, so it only applies to a page still in the trash.
        if (undoing && !previous.deletedAt) throw new Error('That page is not in the trash.')
        const updatedAt = data.updatedAt ? new Date(data.updatedAt) : null
        return tx.page.update({
          where: { id: data.id },
          data: {
            deletedAt: null,
            ...(data.archived !== undefined ? { archived: data.archived } : {}),
            ...(updatedAt && updatedAt.getTime() <= Date.now() ? { updatedAt } : {})
          }
        })
      })
      return serializePage(page)
    },
    purge: async (input) => {
      const data = idInput.parse(input)
      await withTransaction(async (tx) => {
        assertNotLocked(await pageOrGone(tx, data.id), 'purge')
        await tx.page.delete({ where: { id: data.id } })
        await dropUnusedImages(tx)
      })
    },
    listVersions: async (input) => {
      const data = idInput.parse(input)
      const history = await getPrisma().pageVersion.findMany({
        where: { pageId: data.id },
        select: { id: true, createdAt: true }
      })
      const rows = await getPrisma().pageVersion.findMany({
        where: { id: { in: versionsToList(history, new Date()) } },
        select: { id: true, pageId: true, title: true, size: true, createdAt: true },
        orderBy: { createdAt: 'desc' }
      })
      return rows.map(serializeVersionInfo)
    },
    getVersion: async (input) => {
      const data = z.object({ id: z.string().min(1), versionId: z.string().min(1) }).parse(input)
      const prisma = getPrisma()
      const version = await prisma.pageVersion.findUnique({ where: { id: data.versionId } })
      if (!version || version.pageId !== data.id) throw new Error('That version no longer exists.')
      return {
        ...serializeVersionInfo(version),
        content: await versionContent(prisma, version),
        description: version.description
      }
    },
    snapshot: async (input) => {
      const data = idInput.parse(input)
      const version = await withTransaction(async (tx) =>
        snapshotPage(tx, await tx.page.findUniqueOrThrow({ where: { id: data.id } }), true)
      )
      return serializeVersionInfo(version)
    },
    restoreVersion: async (input) => {
      const data = z.object({ id: z.string().min(1), versionId: z.string().min(1) }).parse(input)
      const updated = await withTransaction(async (tx) => {
        const page = await tx.page.findUniqueOrThrow({ where: { id: data.id } })
        const version = await tx.pageVersion.findUniqueOrThrow({ where: { id: data.versionId } })
        if (version.pageId !== page.id) throw new Error('Version does not belong to this page.')
        const restored = { ...version, content: await versionContent(tx, version) }
        assertEditable(page, restored)
        await snapshotPage(tx, page, true)
        return tx.page.update({
          where: { id: page.id },
          data: {
            title: restored.title,
            content: restored.content,
            description: restored.description
          }
        })
      })
      return serializePage(updated)
    },
    listRuns: async (input) => {
      const data = idInput.parse(input)
      const [rows, spaces] = await Promise.all([
        getPrisma().runRecord.findMany({
          where: { pageId: data.id },
          orderBy: { createdAt: 'desc' },
          take: KEEP_RUNS
        }),
        getPrisma().space.findMany({ include: { secrets: true } })
      ])
      // Runs stored by Paper 0.1.8 and older were not redacted, and a script may have read
      // another space's secrets; mask every space's.
      const secrets = allSecretValues(spaces)
      return rows.map((row) => redactAll(serializeRun(row), secrets))
    },
    move: async (input) => {
      const data = z
        .object({
          id: z.string().min(1),
          folderId: z.string().min(1).nullable().optional(),
          beforeId: z.string().min(1).nullable().optional()
        })
        .parse(input)
      // The lock check, the move, and the new order share one transaction.
      await withTransaction(async (tx) => {
        const page = await pageOrGone(tx, data.id)
        assertNotLocked(page, 'move')
        const folderId = data.folderId === undefined ? page.folderId : data.folderId
        if (folderId) {
          assertFolderInSpace(
            await tx.folder.findUnique({ where: { id: folderId } }),
            page.spaceId,
            'page'
          )
        }
        await placePage(tx, page, folderId, data.beforeId)
      })
    }
  },
  run: {
    execute: async (input) => {
      const data = z
        .object({
          language: z.enum(['javascript', 'typescript']),
          source: z.string(),
          spaceId: z.string().min(1),
          pageId: z.string().min(1)
        })
        .parse(input)
      const [spacePages, allPages, spaces, folders] = await Promise.all([
        getPrisma().page.findMany({
          where: { spaceId: data.spaceId, archived: false, deletedAt: null }
        }),
        getPrisma().page.findMany({ where: { archived: false, deletedAt: null } }),
        getPrisma().space.findMany({ include: { secrets: true } }),
        getPrisma().folder.findMany({
          select: { id: true, name: true, parentId: true, spaceId: true }
        })
      ])
      const page = spacePages.find((item) => item.id === data.pageId)
      const isScript = page?.type === 'javascript' || page?.type === 'typescript'
      // A script page runs once at a time. Run blocks in a note share the note's id, so they
      // are told apart by their source.
      const runKey = isScript ? data.pageId : `${data.pageId}\n${data.source}`
      if (runningScripts.has(runKey)) {
        throw new Error('This script is already running. Wait for it to finish, then run it again.')
      }
      runningScripts.add(runKey)
      try {
        const serialized = allPages.map(serializePage)
        const guideData = buildGuideDataPages(data.spaceId)
        const pagesForRun = isGuidePageId(data.pageId) ? [...guideData, ...serialized] : serialized
        const current = page
          ? serializePage(page)
          : {
              id: data.pageId,
              spaceId: data.spaceId,
              folderId: null,
              title: isGuidePageId(data.pageId) ? 'Guide' : 'Untitled',
              type: data.language,
              content: data.source,
              description: '',
              icon: 'BookOpen' as const,
              iconColor: 'slate' as const,
              sortOrder: 0,
              archived: false,
              deletedAt: null,
              locked: false,
              spellcheck: true,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString()
            }
        const { bag: secrets, locked } = buildRunSecrets(spaces, data.spaceId)
        const reply = await executeSnippetAsync(data.language, data.source, {
          page: current,
          pages: pagesForRun,
          spaces: spaces.map((space) => ({ id: space.id, name: space.name })),
          folders,
          secrets
        })
        const result: RunReply = { ...reply }
        delete result.saves
        const outcome = await saveRunPages(
          explainLockedSecrets(redactRunResult(result, secrets), locked),
          checkedSaves(reply, secrets),
          isGuidePageId(data.pageId) ? 'guide' : page ? current : null
        )
        if (page && isScript && page.content === data.source) {
          await withTransaction(async (tx) => {
            await tx.runRecord.create({
              data: {
                pageId: page.id,
                language: data.language,
                source: data.source,
                logs: JSON.stringify(outcome.logs),
                result: outcome.result ?? null,
                error: outcome.error ?? null,
                inputs: '{}'
              }
            })
            await pruneRuns(tx, page.id)
          })
        }
        return outcome
      } finally {
        runningScripts.delete(runKey)
      }
    }
  },
  secrets: {
    encryptionAvailable: async () => isSecretEncryptionAvailable(),
    list: async (input) => {
      const data = z.object({ spaceId: z.string().min(1) }).parse(input)
      const secrets = await getPrisma().secret.findMany({
        where: { spaceId: data.spaceId },
        orderBy: { key: 'asc' }
      })
      return secrets.map(serializeSecret)
    },
    create: async (input) => {
      const data = z
        .object({
          spaceId: z.string().min(1),
          key: z
            .string()
            .trim()
            .min(1)
            .max(80)
            .regex(/^[A-Za-z_][A-Za-z0-9_]*$/, 'Use a name like API_KEY'),
          value: z.string().min(1)
        })
        .parse(input)
      try {
        const secret = await getPrisma().secret.create({
          data: { spaceId: data.spaceId, key: data.key, valueEnc: sealSecret(data.value) }
        })
        return serializeSecret(secret)
      } catch (error) {
        if (isUniqueConstraint(error)) {
          throw new Error(`A secret named ${data.key} already exists. Replace it instead.`)
        }
        throw error
      }
    },
    update: async (input) => {
      const data = z
        .object({
          id: z.string().min(1),
          key: z
            .string()
            .trim()
            .min(1)
            .max(80)
            .regex(/^[A-Za-z_][A-Za-z0-9_]*$/)
            .optional(),
          value: z.string().min(1).optional()
        })
        .parse(input)
      try {
        const secret = await getPrisma().secret.update({
          where: { id: data.id },
          data: {
            ...(data.key !== undefined ? { key: data.key } : {}),
            ...(data.value !== undefined ? { valueEnc: sealSecret(data.value) } : {})
          }
        })
        return serializeSecret(secret)
      } catch (error) {
        if (isUniqueConstraint(error)) {
          throw new Error('A secret with that name already exists in this space.')
        }
        throw error
      }
    },
    delete: async (input) => {
      const data = idInput.parse(input)
      await getPrisma().secret.delete({ where: { id: data.id } })
    }
  }
}
