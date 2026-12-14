import { stat, writeFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import {
  app,
  BrowserWindow,
  dialog,
  type OpenDialogOptions,
  type SaveDialogOptions
} from 'electron'
import type { PickedFiles } from '../shared/api'
import { MAX_PAGE_FILE_BYTES, tooLargeReason } from '../shared/file-limits'
import { buildGuideDataPages, isGuideDataPageId } from '../shared/guide-data'
import { IMPORT_EXTENSIONS, importKind, unsupportedReason } from '../shared/import-files'
import {
  nativeFormat,
  pageAs,
  pageFileBody,
  pageFormats,
  type PageFormat,
  type PageFormatId
} from '../shared/page-formats'
import { exportedType } from '../shared/page-types'
import { displayTitle } from '../shared/titles'
import { getPrisma } from './db'
import { isMissingFile, MAX_IMPORT_BYTES, readTextFile, safeSegment } from './safe-path'

/** A safe file name for a page: its title without a page extension, then the format's own. */
export function exportFileName(title: string, extension: string): string {
  return `${safeSegment(displayTitle(title.trim()))}${extension}`
}

type StoredPage = { title: string; type: string; content: string }

async function loadPage(id: string): Promise<StoredPage> {
  if (isGuideDataPageId(id)) {
    const found = buildGuideDataPages('').find((page) => page.id === id)
    if (found) return found
  }
  return getPrisma().page.findUniqueOrThrow({ where: { id } })
}

function formatFor(type: StoredPage['type'], format?: PageFormatId): PageFormat {
  const known = exportedType(type)
  if (!format) return nativeFormat(known)
  const found = pageFormats(known).find((item) => item.id === format)
  if (!found) throw new Error(`This page cannot be exported as ${format}.`)
  return found
}

async function pageBody(page: StoredPage, format: PageFormat): Promise<string> {
  const type = exportedType(page.type)
  const titles =
    type === 'markdown'
      ? new Map(
          (await getPrisma().page.findMany({ select: { id: true, title: true } })).map((row) => [
            row.id,
            row.title
          ])
        )
      : new Map<string, string>()
  const options = { pageTitle: (id: string): string | undefined => titles.get(id) }
  // The page's own format is written as stored, so nothing is lost on the way out.
  if (format.id === nativeFormat(type).id) return pageFileBody(type, page.content, options)
  const text = pageAs(type, page.content, format.id, options)
  return text.endsWith('\n') || !text ? text : `${text}\n`
}

/** Writes one page to `filePath` in `format` (its own format when left out). */
export async function exportPageTo(
  id: string,
  filePath: string,
  format?: PageFormatId
): Promise<string> {
  const page = await loadPage(id)
  await writeFile(filePath, await pageBody(page, formatFor(page.type, format)), 'utf8')
  return filePath
}

let lastFolder: string | null = null

/** Asks where to save one page, then writes it. Null when the dialog is cancelled. */
export async function exportPage(id: string, format?: PageFormatId): Promise<string | null> {
  const page = await loadPage(id)
  const target = formatFor(page.type, format)
  // Fails here, before the dialog, when the page cannot be written this way.
  const body = await pageBody(page, target)
  const options: SaveDialogOptions = {
    title: 'Export page',
    buttonLabel: 'Export',
    defaultPath: join(
      lastFolder ?? app.getPath('documents'),
      exportFileName(page.title, target.extension)
    ),
    filters: [{ name: target.label, extensions: [target.extension.slice(1)] }],
    properties: ['createDirectory', 'showOverwriteConfirmation']
  }
  const parent = BrowserWindow.getFocusedWindow()
  const picked = parent
    ? await dialog.showSaveDialog(parent, options)
    : await dialog.showSaveDialog(options)
  if (picked.canceled || !picked.filePath) return null
  await writeFile(picked.filePath, body, 'utf8')
  lastFolder = dirname(picked.filePath)
  return picked.filePath
}

/** Reads the files to import. One that cannot be read is reported, and the rest still come. */
export async function readImportFiles(paths: string[]): Promise<PickedFiles> {
  const result: PickedFiles = { files: [], skipped: [] }
  let total = 0
  for (const path of paths) {
    const name = basename(path)
    if (!importKind(name)) {
      result.skipped.push({ name, reason: unsupportedReason(name) })
      continue
    }
    try {
      const info = await stat(path)
      if (!info.isFile()) {
        result.skipped.push({ name, reason: 'Not a file.' })
      } else if (info.size > MAX_PAGE_FILE_BYTES) {
        result.skipped.push({ name, reason: tooLargeReason(info.size) })
      } else if (total + info.size > MAX_IMPORT_BYTES) {
        result.skipped.push({ name, reason: 'Too much to import at once (over 256 MB of files).' })
      } else {
        const content = await readTextFile(path, MAX_PAGE_FILE_BYTES)
        total += info.size
        result.files.push({ name, content })
      }
    } catch (cause) {
      const reason = isMissingFile(cause) ? 'The file is no longer there.' : 'Could not be read.'
      result.skipped.push({ name, reason })
    }
  }
  return result
}

/** Lets the user pick any number of files to import. Null when the dialog is cancelled. */
export async function pickImportFiles(): Promise<PickedFiles | null> {
  const options: OpenDialogOptions = {
    title: 'Import files',
    buttonLabel: 'Import',
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'Pages', extensions: IMPORT_EXTENSIONS },
      { name: 'Tables', extensions: ['csv', 'tsv'] },
      { name: 'JSON', extensions: ['json'] },
      { name: 'Notes', extensions: ['md', 'markdown', 'txt'] },
      { name: 'Scripts', extensions: ['js', 'mjs', 'cjs', 'ts'] }
    ]
  }
  const parent = BrowserWindow.getFocusedWindow()
  const picked = parent
    ? await dialog.showOpenDialog(parent, options)
    : await dialog.showOpenDialog(options)
  if (picked.canceled || picked.filePaths.length === 0) return null
  return readImportFiles(picked.filePaths)
}
