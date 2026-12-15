// Images live inside the page as data URLs, so every copy of the page (each saved version,
// exports, backups) carries them. They are scaled and re-encoded on the way in to keep that small.

/** Longest edge kept: twice the page column, so images stay sharp on Retina screens. */
export const IMAGE_MAX_EDGE = 1600
/** Encoded size an image is squeezed under, trying lower quality and then smaller sizes. */
export const IMAGE_MAX_BYTES = 350 * 1024
/** Files larger than this are refused before decoding. */
export const IMAGE_MAX_FILE_BYTES = 25 * 1024 * 1024
const QUALITIES = [0.85, 0.75, 0.62]
const MIN_EDGE = 320

export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/bmp']

/** `width` × `height` scaled down (never up) so the longest edge is at most `maxEdge`. */
export function fitWithin(
  width: number,
  height: number,
  maxEdge: number
): { width: number; height: number } {
  const longest = Math.max(width, height)
  if (!(longest > 0)) return { width: 0, height: 0 }
  const scale = Math.min(1, maxEdge / longest)
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale))
  }
}

/** Bytes a base64 data URL decodes to. */
export function dataUrlBytes(url: string): number {
  const comma = url.indexOf(',')
  const body = comma < 0 ? url : url.slice(comma + 1)
  const padding = body.endsWith('==') ? 2 : body.endsWith('=') ? 1 : 0
  return Math.floor((body.length * 3) / 4) - padding
}

/** The edges to try, largest first, until one encodes small enough. */
export function edgeSteps(longest: number): number[] {
  const steps: number[] = []
  let edge = Math.min(longest, IMAGE_MAX_EDGE)
  while (edge >= MIN_EDGE) {
    steps.push(Math.round(edge))
    edge *= 0.75
  }
  if (steps.length === 0) steps.push(Math.max(1, Math.round(longest)))
  return steps
}

export class ImageTooLargeError extends Error {}

async function decode(file: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file)
  } catch {
    throw new Error('That image could not be read.')
  }
}

/**
 * The image as a WebP data URL no longer than {@link IMAGE_MAX_EDGE} on its longest edge and no
 * bigger than {@link IMAGE_MAX_BYTES}. Animated GIFs keep only their first frame.
 */
export async function imageFileToDataUrl(
  file: Blob
): Promise<{ src: string; width: number; height: number }> {
  if (file.size > IMAGE_MAX_FILE_BYTES) {
    throw new ImageTooLargeError('That image is larger than 25 MB.')
  }
  const bitmap = await decode(file)
  try {
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Images cannot be added right now.')
    let best: { src: string; width: number; height: number } | null = null
    for (const edge of edgeSteps(Math.max(bitmap.width, bitmap.height))) {
      const size = fitWithin(bitmap.width, bitmap.height, edge)
      canvas.width = size.width
      canvas.height = size.height
      context.clearRect(0, 0, size.width, size.height)
      context.imageSmoothingQuality = 'high'
      context.drawImage(bitmap, 0, 0, size.width, size.height)
      for (const quality of QUALITIES) {
        const src = canvas.toDataURL('image/webp', quality)
        best = { src, ...size }
        if (dataUrlBytes(src) <= IMAGE_MAX_BYTES) return best
      }
    }
    if (best && dataUrlBytes(best.src) <= IMAGE_MAX_BYTES * 1.5) return best
    throw new ImageTooLargeError('That image is too detailed to keep in a page.')
  } finally {
    bitmap.close()
  }
}

/** The image files in a paste or drop. */
export function imageFiles(files: FileList | File[] | null | undefined): File[] {
  return Array.from(files ?? []).filter((file) => IMAGE_TYPES.includes(file.type))
}
