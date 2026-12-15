/** The largest file Paper reads into one page (a picked or dropped file, a file in a space export). */
export const MAX_PAGE_FILE_BYTES = 25 * 1024 * 1024

/** A byte count as whole megabytes, rounded up: "26 MB". */
export function megabytes(bytes: number): string {
  return `${Math.ceil(bytes / (1024 * 1024))} MB`
}

/** Why a file of this size cannot become a page, without its name. */
export function tooLargeReason(bytes: number, limit = MAX_PAGE_FILE_BYTES): string {
  return `Too large (${megabytes(bytes)}). Paper opens files up to ${megabytes(limit)}.`
}

/** The same, naming the file. */
export function tooLargeMessage(name: string, bytes: number, limit = MAX_PAGE_FILE_BYTES): string {
  return `"${name}" is too large (${megabytes(bytes)}). Paper opens files up to ${megabytes(limit)}.`
}
