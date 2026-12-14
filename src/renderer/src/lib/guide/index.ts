import type { Page } from '@shared/api'
import { GUIDE_PAGE_ID } from '@shared/guide-data'
import type { DocJson } from '@/lib/doc-build'
import { guideContent } from '@/lib/guide/content'
import { guideEntry, guideLongTitle } from '@/lib/guide/nav'

export { GUIDE_PAGE_ID, isGuidePageId } from '@shared/guide-data'
export { isKnownGuidePage } from '@/lib/guide/nav'

const docs = new Map<string, string>()

/** A Guide page's doc as stored text, built the first time it is asked for. */
function guideText(id: string): string {
  let text = docs.get(id)
  if (text === undefined) {
    text = JSON.stringify(buildGuideDoc(id))
    docs.set(id, text)
  }
  return text
}

export function buildGuideDoc(id: string = GUIDE_PAGE_ID): DocJson {
  const build = guideContent(id)
  if (!build) throw new Error('This Guide page is no longer there.')
  return build()
}

export function buildGuidePage(spaceId: string, id: string = GUIDE_PAGE_ID): Page {
  const entry = guideEntry(id)
  if (!entry) throw new Error('This Guide page is no longer there.')
  const now = new Date().toISOString()
  return {
    id,
    spaceId,
    folderId: null,
    title: guideLongTitle(id),
    type: 'markdown',
    content: guideText(id),
    description: entry.blurb,
    icon: entry.icon,
    iconColor: entry.color,
    sortOrder: 0,
    archived: false,
    deletedAt: null,
    locked: true,
    spellcheck: false,
    createdAt: now,
    updatedAt: now
  }
}
