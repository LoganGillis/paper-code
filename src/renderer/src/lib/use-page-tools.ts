import { useCallback } from 'react'
import { toast } from 'sonner'
import { buildGuideDataPages } from '@shared/guide-data'
import { pageAs, pageFormats } from '@shared/page-formats'
import { displayTitle } from '@shared/titles'
import { useConfirm } from '@/lib/confirm'
import { buildGuidePage } from '@/lib/guide'
import { errorText, showError } from '@/lib/notify'
import { flushPage } from '@/lib/page-panes'
import { importLine, pagePath } from '@/lib/page-refs'
import { type ToolActionId, type ToolPage, virtualKind } from '@/lib/page-tools'
import { collectPages } from '@/lib/pages'
import { api } from '@/lib/rpc'
import { blockText, findRunBlock, parseBlockPageId } from '@/lib/run-block'
import { openToolDialog } from '@/lib/tool-dialogs'
import { useWorkspace } from '@/lib/workspace'

/** Saves what open panes hold for a page; false when a save failed (it has said why). */
async function saved(pageId: string): Promise<boolean> {
  try {
    await flushPage(pageId)
    return true
  } catch {
    return false
  }
}

/** The text a page holds right now, typed edits included. Null when it could not be read. */
export async function currentContent(page: ToolPage): Promise<string | null> {
  const virtual = virtualKind(page.id)
  if (virtual === 'guide') return buildGuidePage(page.spaceId, page.id).content
  if (virtual === 'guide-data') {
    return buildGuideDataPages(page.spaceId).find((item) => item.id === page.id)?.content ?? null
  }
  if (virtual === 'block') {
    const ref = parseBlockPageId(page.id)
    if (!ref || !(await saved(ref.pageId))) return null
    const parent = await api.pages.get({ id: ref.pageId })
    const block = findRunBlock(parent.content, ref.blockId)
    return block ? blockText(block) : null
  }
  if (!(await saved(page.id))) return null
  return (await api.pages.get({ id: page.id })).content
}

function copyText(text: string, message: string): void {
  navigator.clipboard
    .writeText(text)
    .then(() => toast(message, { duration: 2000 }))
    .catch((cause) => showError(errorText(cause, 'Could not copy to the clipboard')))
}

/** Runs a page tool. Every menu, the tab strip, and the palette go through here. */
export function usePageTools(): (page: ToolPage, action: ToolActionId) => Promise<void> {
  const {
    trees,
    selectPage,
    openBeside,
    duplicatePage,
    updatePageFlags,
    archivePage,
    unarchivePage,
    restorePage,
    deletePage,
    purgePage,
    tools
  } = useWorkspace()
  const confirm = useConfirm()

  return useCallback(
    async (page: ToolPage, action: ToolActionId): Promise<void> => {
      const title = displayTitle(page.title) || 'Untitled'
      try {
        switch (action.kind) {
          case 'open-tab':
            return await selectPage(page.id, page.spaceId, { newTab: true })
          case 'open-beside':
            return await openBeside(page.id, page.spaceId)
          case 'open-parent': {
            const ref = parseBlockPageId(page.id)
            if (ref) await selectPage(ref.pageId, page.spaceId)
            return
          }
          case 'duplicate':
            if (await saved(page.id)) await duplicatePage(page.id)
            return
          case 'convert':
            await tools.convertPage(page.id, action.to)
            return
          case 'copy-as': {
            const content = await currentContent(page)
            if (content == null) return
            const titles = new Map(collectPages(trees).map((hit) => [hit.page.id, hit.page.title]))
            const text = pageAs(page.type, content, action.format, {
              pageTitle: (id) => titles.get(id)
            })
            const label = pageFormats(page.type).find((item) => item.id === action.format)?.label
            copyText(text, `Copied as ${label ?? action.format}`)
            return
          }
          case 'copy-path':
            copyText(pagePath(page, trees), 'Copied the path')
            return
          case 'copy-import': {
            const line = importLine(page, trees)
            if (line) copyText(line, 'Copied the line')
            return
          }
          case 'export': {
            if (!virtualKind(page.id) && !(await saved(page.id))) return
            const path = await api.app.exportPage({ id: page.id, format: action.format })
            if (path) toast('Exported', { description: path, duration: 4000 })
            return
          }
          case 'move':
            openToolDialog({
              kind: 'move',
              subject: { kind: 'page', id: page.id, folderId: page.folderId },
              spaceId: page.spaceId,
              title
            })
            return
          case 'info':
            openToolDialog({ kind: 'info', pageId: page.id, spaceId: page.spaceId })
            return
          case 'history':
            openToolDialog({ kind: 'history', pageId: page.id })
            return
          case 'runs':
            openToolDialog({ kind: 'runs', pageId: page.id })
            return
          case 'lock':
            return await updatePageFlags(page.id, { locked: !page.locked })
          case 'spellcheck':
            return await updatePageFlags(page.id, { spellcheck: !page.spellcheck })
          case 'archive':
            return await archivePage(page.id)
          case 'unarchive':
            return await unarchivePage(page.id)
          case 'restore':
            return await restorePage(page.id)
          case 'trash':
            return await deletePage(page.id)
          case 'purge': {
            const ok = await confirm({
              title: 'Delete this page forever?',
              description: `${title} will be removed for good. This cannot be undone.`,
              confirmLabel: 'Delete forever'
            })
            if (ok) await purgePage(page.id)
            return
          }
        }
      } catch (cause) {
        showError(errorText(cause, 'That did not work'))
      }
    },
    [
      archivePage,
      confirm,
      deletePage,
      duplicatePage,
      openBeside,
      purgePage,
      restorePage,
      selectPage,
      tools,
      trees,
      unarchivePage,
      updatePageFlags
    ]
  )
}
