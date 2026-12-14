import { readFile, realpath, stat } from 'node:fs/promises'
import { basename, isAbsolute, relative, resolve, sep } from 'node:path'

/** The largest file Paper reads into one page (a picked CSV, a file in a space export). */
export const MAX_PAGE_FILE_BYTES = 25 * 1024 * 1024
/** The largest backup file, or space export in all, that Paper reads. */
export const MAX_IMPORT_BYTES = 256 * 1024 * 1024

const RESERVED_NAME = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i

/**
 * Turns a page, folder, or space name into one safe file or folder name: no separators or
 * characters Windows rejects, never `.` or `..`, no trailing dot or space, no device name.
 */
export function safeSegment(value: string): string {
  let cleaned = ''
  for (const char of value) {
    const code = char.charCodeAt(0)
    cleaned += code < 32 || '<>:"/\\|?*'.includes(char) ? '-' : char
  }
  cleaned = cleaned.trim()
  if (!cleaned) return 'Untitled'
  if (/^\.+$/.test(cleaned)) return '_'
  cleaned = cleaned.replace(/[. ]+$/, '_')
  return RESERVED_NAME.test(cleaned) ? `_${cleaned}` : cleaned
}

function megabytes(bytes: number): string {
  return `${Math.ceil(bytes / (1024 * 1024))} MB`
}

/** Reads a UTF-8 file, refusing one over `limit` bytes before reading any of it. */
export async function readTextFile(path: string, limit: number): Promise<string> {
  const info = await stat(path)
  if (!info.isFile()) throw new Error(`"${basename(path)}" is not a file.`)
  if (info.size > limit) {
    throw new Error(
      `"${basename(path)}" is too large (${megabytes(info.size)}). Paper opens files up to ${megabytes(limit)}.`
    )
  }
  return readFile(path, 'utf8')
}

/** True for the error a missing file or folder gives. */
export function isMissingFile(cause: unknown): boolean {
  const code = (cause as { code?: unknown } | null)?.code
  return code === 'ENOENT' || code === 'ENOTDIR'
}

/** True when `target` is `root` itself or somewhere below it (both already absolute). */
export function isInside(root: string, target: string): boolean {
  const rel = relative(root, target)
  return rel === '' || (!isAbsolute(rel) && rel !== '..' && !rel.startsWith(`..${sep}`))
}

/** Throws unless `target` is strictly inside `root`. Call it before writing anything under `root`. */
export function assertInside(root: string, target: string): void {
  const base = resolve(root)
  const full = resolve(target)
  if (full === base || !isInside(base, full)) {
    throw new Error(`"${target}" is outside the export folder.`)
  }
}

/**
 * Resolves a manifest path against the chosen folder and rejects anything that lands outside
 * it, including through `..`, absolute paths, drive letters, or symlinks.
 */
export async function resolveInside(root: string, manifestPath: string): Promise<string> {
  const base = resolve(root)
  const target = resolve(base, manifestPath)
  if (!isInside(base, target)) {
    throw new Error(`"${manifestPath}" points outside the export folder.`)
  }
  const [realBase, realTarget] = await Promise.all([
    realpath(base),
    realpath(target).catch(() => null)
  ])
  if (realTarget && !isInside(realBase, realTarget)) {
    throw new Error(`"${manifestPath}" points outside the export folder.`)
  }
  return target
}
