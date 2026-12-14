import { z } from 'zod'
import { ICON_COLOR_IDS, ICON_NAMES } from '../shared/icons'
import { docToMarkdown, markdownToDoc } from '../shared/markdown-transfer'
import type { PageType } from '../shared/api'
import { isPageType } from '../shared/page-types'

/** Unknown page types (from a newer or older Paper) import as Markdown instead of failing. */
const pageType = z.string().transform((value): PageType => (isPageType(value) ? value : 'markdown'))

const date = z.string().refine((value) => !Number.isNaN(Date.parse(value)), 'Invalid date')
const id = z.string().min(1)
const color = z.enum(ICON_COLOR_IDS).catch('slate')

const folder = z.object({
  id,
  parentId: id.nullable().catch(null),
  name: z.string(),
  icon: z.enum(ICON_NAMES).catch('Folder'),
  iconColor: color,
  sortOrder: z.number().int().catch(0)
})

const version = z.object({
  title: z.string(),
  content: z.string(),
  description: z.string().catch(''),
  createdAt: date
})

const run = z.object({
  language: z.string(),
  source: z.string(),
  logs: z.string().catch('[]'),
  result: z.string().nullable().catch(null),
  error: z.string().nullable().catch(null),
  inputs: z.string().catch('{}'),
  createdAt: date
})

const page = z.object({
  id,
  folderId: id.nullable().catch(null),
  title: z.string(),
  type: pageType,
  content: z.string(),
  description: z.string().catch(''),
  icon: z.enum(ICON_NAMES).catch('FileText'),
  iconColor: color,
  sortOrder: z.number().int().catch(0),
  archived: z.boolean().catch(false),
  deletedAt: date.nullable().catch(null),
  locked: z.boolean().catch(false),
  spellcheck: z.boolean().catch(true),
  versions: z.array(version).catch([]),
  runs: z.array(run).catch([])
})

const space = z.object({
  name: z.string().min(1),
  icon: z.enum(ICON_NAMES).catch('BookOpen'),
  iconColor: color,
  secretsExposed: z.boolean().catch(false),
  secretKeys: z.array(z.string()).catch([]),
  folders: z.array(folder).default([]),
  pages: z.array(page).default([])
})

export const backupSchema = z.object({
  version: z.literal(1),
  exportedAt: z.string().optional(),
  spaces: z.array(space),
  /** Image data URLs by SHA-256, for the `paper-image:` references in version content. */
  images: z.record(z.string(), z.string()).catch({}).optional()
})

export type Backup = z.infer<typeof backupSchema>

function unknownTypeWarning(name: string, type: unknown): string {
  return `"${name}" has an unknown page type (${String(type)}) and was imported as Markdown.`
}

/** The first id that appears twice, if any. Links are remapped by id, so ids must be unique. */
function repeatedId(ids: string[]): string | null {
  const seen = new Set<string>()
  for (const value of ids) {
    if (seen.has(value)) return value
    seen.add(value)
  }
  return null
}

/**
 * Checks a parsed backup file before anything is written. Missing cosmetic fields get defaults;
 * an unknown page type becomes Markdown (noted in `warnings`); a wrong shape or bad date rejects
 * the whole file.
 */
export function parseBackup(raw: unknown, warnings: string[] = []): Backup {
  const parsed = backupSchema.safeParse(raw)
  if (parsed.success) {
    const spaces = parsed.data.spaces
    const page = repeatedId(spaces.flatMap((item) => item.pages.map((row) => row.id)))
    if (page) {
      throw new Error(`Unsupported or damaged Paper backup: page id "${page}" appears twice.`)
    }
    const folder = repeatedId(spaces.flatMap((item) => item.folders.map((row) => row.id)))
    if (folder) {
      throw new Error(`Unsupported or damaged Paper backup: folder id "${folder}" appears twice.`)
    }
    const input = raw as { spaces: Array<{ pages?: Array<{ type?: unknown }> }> }
    parsed.data.spaces.forEach((space, s) =>
      space.pages.forEach((page, p) => {
        const original = input.spaces[s]?.pages?.[p]?.type
        if (original === page.type) return
        warnings.push(unknownTypeWarning(page.title, original))
        // Keep the text readable in the Markdown editor.
        page.content = markdownToDoc(docToMarkdown(page.content))
      })
    )
    return parsed.data
  }
  const issue = parsed.error.issues[0]
  const where = issue?.path.length ? ` at ${issue.path.join('.')}` : ''
  throw new Error(`Unsupported or damaged Paper backup${where}: ${issue?.message ?? 'invalid'}.`)
}

/** Older exports have no names or order; import falls back to the file names. */
const optionalName = z.string().trim().min(1).optional().catch(undefined)
const optionalOrder = z.number().int().optional().catch(undefined)

const manifestFolder = z.object({
  path: z.string().min(1),
  name: optionalName,
  icon: z.enum(ICON_NAMES).catch('Folder'),
  iconColor: color,
  sortOrder: optionalOrder
})

const manifestPage = z.object({
  id,
  path: z.string().trim().min(1),
  title: optionalName,
  type: pageType,
  icon: z.enum(ICON_NAMES).catch('FileText'),
  iconColor: color,
  description: z.string().catch(''),
  sortOrder: optionalOrder
})

export const manifestSchema = z.object({
  version: z.literal(1),
  space: z.object({
    name: z.string().min(1),
    icon: z.enum(ICON_NAMES).catch('BookOpen'),
    iconColor: color
  }),
  folders: z.array(manifestFolder).default([]),
  pages: z.array(manifestPage).default([]),
  secretKeys: z.array(z.string()).catch([])
})

export type Manifest = z.infer<typeof manifestSchema>

/**
 * Checks the `paper.json` of a space export folder before anything is written. Missing cosmetic
 * fields get defaults; an unknown page type becomes Markdown (noted in `warnings`, and the file is
 * the `.md` an export writes for it); a wrong shape rejects the whole import.
 */
export function parseManifest(raw: string, warnings: string[] = []): Manifest {
  let json: unknown
  try {
    json = JSON.parse(raw)
  } catch {
    throw new Error('Unsupported or damaged Paper export: paper.json is not valid JSON.')
  }
  const parsed = manifestSchema.safeParse(json)
  if (parsed.success) {
    const page = repeatedId(parsed.data.pages.map((row) => row.id))
    if (page) {
      throw new Error(`Unsupported or damaged Paper export: page id "${page}" appears twice.`)
    }
    const input = json as { pages?: Array<{ type?: unknown }> }
    parsed.data.pages.forEach((page, index) => {
      const original = input.pages?.[index]?.type
      if (original !== page.type) warnings.push(unknownTypeWarning(page.path, original))
    })
    return parsed.data
  }
  const issue = parsed.error.issues[0]
  const where = issue?.path.length ? ` at ${issue.path.join('.')}` : ''
  throw new Error(`Unsupported or damaged Paper export${where}: ${issue?.message ?? 'invalid'}.`)
}
