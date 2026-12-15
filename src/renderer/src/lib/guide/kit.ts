import { guidePageId } from '@shared/guide-data'
import { code, pageLink, runnableCode, type BlockNode, type InlineNode } from '@/lib/doc-build'
import { isMac } from '@/lib/platform'

export * from '@/lib/doc-build'
export { GUIDE_ORDERS_ID, GUIDE_PRODUCTS_ID } from '@shared/guide-data'

/** An inline link to another Guide page, by path (`'helpers/dates'`). */
export const guideLink = (path: string): InlineNode => pageLink(guidePageId(path))

/** A runnable example. Ids only need to be unique within one Guide page. */
export const example = (id: string, source: string): BlockNode =>
  runnableCode(source.trim(), 'javascript', `guide-${id}`)

const MODIFIERS: Record<string, string> = { '⌘': 'Ctrl', '⇧': 'Shift', '⌥': 'Alt', '⌃': 'Ctrl' }
const NAMED: Record<string, string> = { '↵': 'Enter', '⌫': 'Backspace' }

/** A Mac shortcut such as `⌘⇧P` as Windows and Linux spell it: `Ctrl+Shift+P`. */
export function pcKeys(mac: string): string {
  const parts: string[] = []
  let rest = mac
  while (rest && MODIFIERS[rest[0]]) {
    parts.push(MODIFIERS[rest[0]])
    rest = rest.slice(1)
  }
  if (rest) parts.push(NAMED[rest] ?? rest)
  return parts.join('+')
}

/** A shortcut, written the Mac way, shown the way this computer spells it. */
export const kbd = (mac: string): InlineNode => code(isMac() ? mac : pcKeys(mac))
