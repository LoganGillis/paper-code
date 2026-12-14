import type { RunLog, RunResult, SavedPage, SavedPageType, UnsavedPage } from '../shared/api'
import { defaultColorForPage, defaultIconForPage, normalizeColor } from '../shared/icons'
import { PAGE_TYPES } from '../shared/page-types'
import { redactSave, secretRedactor } from '../shared/redact'
import {
  MAX_SAVES,
  NOT_SAVED_AFTER_ERROR,
  SaveSink,
  checkSave,
  type RunReply,
  type RunSave
} from '../shared/run-limits'
import type { Tx } from './db'

type StoredPage = {
  id: string
  title: string
  content: string
  description: string
  locked: boolean
}

/** Saves the page's current text as a version before it is replaced. */
export type Snapshot = (tx: Tx, page: StoredPage) => Promise<unknown>

/** Where a run's pages go: the space and folder of the page that ran. */
export type SaveHome = { spaceId: string; folderId: string | null }

export const GUIDE_NOT_SAVED = 'The Guide does not save pages.'
export const NO_HOME = 'Only a script on a page can save pages.'

function unsaved(save: RunSave, reason: string): UnsavedPage {
  return { title: save.title, type: save.type, reason }
}

/** The saves in a reply, checked again and with every secret masked. Bad ones become `unsaved`. */
export function checkedSaves(
  reply: RunReply,
  secrets: Record<string, string>
): { saves: RunSave[]; unsaved: UnsavedPage[] } {
  const redact = secretRedactor(secrets)
  const sink = new SaveSink()
  const rejected: UnsavedPage[] = []
  for (const raw of (Array.isArray(reply.saves) ? reply.saves : []).slice(0, MAX_SAVES * 4)) {
    try {
      sink.add(redactSave(checkSave(raw), redact))
    } catch (cause) {
      const type: SavedPageType = raw?.type === 'json' ? 'json' : 'csv'
      rejected.push({
        title: redact(String(raw?.title ?? '')).slice(0, 120),
        type,
        reason: cause instanceof Error ? redact(cause.message) : 'Not saved'
      })
    }
  }
  return { saves: sink.saves, unsaved: rejected }
}

function lineCount(text: string): number {
  return text === '' ? 0 : text.replace(/\n$/, '').split('\n').length
}

/** What a Guide run would have saved, as log lines. */
export function guideSaveLogs(saves: RunSave[]): RunLog[] {
  return saves.map((save) => {
    const lines = lineCount(save.content)
    return {
      level: 'info',
      message: `${GUIDE_NOT_SAVED} Elsewhere this would save the ${PAGE_TYPES[save.type].label} page "${save.title}" (${lines} line${lines === 1 ? '' : 's'}).`
    }
  })
}

/**
 * Writes a run's pages next to the page that ran: a live page of the same title and type there
 * is replaced after a version snapshot, otherwise a page is created. A locked page, or a title
 * several pages share, is left alone and reported. Call inside one `withTransaction`.
 */
export async function writeRunSaves(
  tx: Tx,
  home: SaveHome,
  saves: RunSave[],
  snapshot: Snapshot
): Promise<{ saved: SavedPage[]; unsaved: UnsavedPage[] }> {
  const saved: SavedPage[] = []
  const failed: UnsavedPage[] = []
  if (saves.length === 0) return { saved, unsaved: failed }
  const space = await tx.space.findUnique({ where: { id: home.spaceId } })
  const folder = home.folderId ? await tx.folder.findUnique({ where: { id: home.folderId } }) : null
  if (!space || (home.folderId && folder?.spaceId !== space.id)) {
    const reason = 'The folder this script is in is gone, so nothing was saved.'
    return { saved, unsaved: saves.map((save) => unsaved(save, reason)) }
  }
  for (const save of saves) {
    const label = PAGE_TYPES[save.type].label
    const targets = (
      await tx.page.findMany({
        where: {
          spaceId: space.id,
          folderId: home.folderId,
          type: save.type,
          archived: false,
          deletedAt: null
        }
      })
    ).filter((page) => page.title.trim() === save.title)
    if (targets.length > 1) {
      failed.push(
        unsaved(
          save,
          `${targets.length} ${label} pages here are titled "${save.title}". Rename one so the save knows which to replace.`
        )
      )
      continue
    }
    const target = targets[0]
    if (target?.locked) {
      failed.push(unsaved(save, `"${target.title}" is locked, so it was not replaced.`))
      continue
    }
    if (target) {
      if (target.content !== save.content) {
        await snapshot(tx, target)
        await tx.page.update({ where: { id: target.id }, data: { content: save.content } })
      }
      saved.push({
        id: target.id,
        spaceId: space.id,
        title: target.title,
        type: save.type,
        action: 'replaced'
      })
      continue
    }
    const created = await tx.page.create({
      data: {
        title: save.title,
        type: save.type,
        content: save.content,
        description: '',
        icon: defaultIconForPage(save.type),
        iconColor: normalizeColor((folder ?? space).iconColor, defaultColorForPage(save.type)),
        spaceId: space.id,
        folderId: home.folderId
      }
    })
    saved.push({
      id: created.id,
      spaceId: space.id,
      title: created.title,
      type: save.type,
      action: 'created'
    })
  }
  return { saved, unsaved: failed }
}

/** The run result with its save lists, empty lists left out. */
export function withSaves(
  result: RunResult,
  saved: SavedPage[],
  notSaved: UnsavedPage[]
): RunResult {
  const unsavedAll = [...(result.unsaved ?? []), ...notSaved]
  return {
    ...result,
    ...(saved.length > 0 ? { saved } : {}),
    ...(unsavedAll.length > 0 ? { unsaved: unsavedAll } : {})
  }
}

/** Every save marked as not written because the run failed. */
export function failedRunSaves(saves: RunSave[]): UnsavedPage[] {
  return saves.map((save) => unsaved(save, NOT_SAVED_AFTER_ERROR))
}
