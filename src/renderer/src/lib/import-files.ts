import { toast } from 'sonner'
import type { PickedFiles } from '@shared/api'
import { MAX_PAGE_FILE_BYTES, tooLargeReason } from '@shared/file-limits'
import {
  importKind,
  importSummary,
  unsupportedReason,
  type SkippedFile
} from '@shared/import-files'

/** True while a drag carries files from outside the app. */
export function dragHasFiles(transfer: DataTransfer | null): boolean {
  return Boolean(transfer && Array.from(transfer.types).includes('Files'))
}

/** Reads dropped files the way main reads picked ones: unsupported and too large are skipped. */
export async function readDroppedFiles(list: ArrayLike<File>): Promise<PickedFiles> {
  const result: PickedFiles = { files: [], skipped: [] }
  for (const file of Array.from(list)) {
    if (!importKind(file.name)) {
      result.skipped.push({ name: file.name, reason: unsupportedReason(file.name) })
    } else if (file.size > MAX_PAGE_FILE_BYTES) {
      result.skipped.push({ name: file.name, reason: tooLargeReason(file.size) })
    } else {
      try {
        result.files.push({ name: file.name, content: await file.text() })
      } catch {
        result.skipped.push({ name: file.name, reason: 'Could not be read.' })
      }
    }
  }
  return result
}

/** Says what an import did, listing each skipped file and why. */
export function reportImport(imported: number, skipped: SkippedFile[]): void {
  const title = importSummary(imported, skipped.length)
  const shown = skipped.slice(0, 6).map((file) => `${file.name}: ${file.reason}`)
  if (skipped.length > shown.length) shown.push(`And ${skipped.length - shown.length} more.`)
  const description = shown.length ? shown.join('\n') : undefined
  if (imported === 0 && skipped.length > 0) {
    toast.error(title, { description, duration: 10000, closeButton: true })
  } else {
    toast(title, { description, duration: skipped.length ? 10000 : 4000 })
  }
}
