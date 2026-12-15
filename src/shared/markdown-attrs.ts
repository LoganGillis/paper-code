// Checks for the attribute values of rich Markdown blocks. Stored docs, pasted HTML and imported
// Markdown all pass through these, so a value that reaches `style` or `src` is always one of ours.

export const CALLOUT_KINDS = ['note', 'tip', 'warning', 'danger'] as const
export type CalloutKind = (typeof CALLOUT_KINDS)[number]

export const IMAGE_ALIGNS = ['left', 'center', 'right'] as const
export type ImageAlign = (typeof IMAGE_ALIGNS)[number]

/** Images are kept inside the doc as data URLs of these types; nothing is ever fetched. */
const IMAGE_SRC = /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/

export const MIN_IMAGE_WIDTH = 48
export const MAX_IMAGE_WIDTH = 2000

export function calloutKind(value: unknown): CalloutKind {
  return (CALLOUT_KINDS as readonly unknown[]).includes(value) ? (value as CalloutKind) : 'note'
}

export function imageAlign(value: unknown): ImageAlign {
  return (IMAGE_ALIGNS as readonly unknown[]).includes(value) ? (value as ImageAlign) : 'center'
}

export function isImageSrc(value: unknown): value is string {
  return typeof value === 'string' && IMAGE_SRC.test(value)
}

/** A display width in CSS pixels, or null for the image's natural width. */
export function imageWidth(value: unknown): number | null {
  const width = typeof value === 'string' ? Number(value) : value
  if (typeof width !== 'number' || !Number.isFinite(width) || width <= 0) return null
  return Math.round(Math.min(MAX_IMAGE_WIDTH, Math.max(MIN_IMAGE_WIDTH, width)))
}

/** A toggle heading level (1–3), or null for a plain toggle. */
export function toggleLevel(value: unknown): 1 | 2 | 3 | null {
  const level = typeof value === 'string' ? Number(value) : value
  return level === 1 || level === 2 || level === 3 ? level : null
}

/** `YYYY-MM-DD` when `value` is a real calendar date, else null. */
export function isoDate(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim())
  if (!match) return null
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
    ? match[0]
    : null
}

export const CODE_LANGUAGE_PATTERN = /^[\w+#.-]{1,32}$/
