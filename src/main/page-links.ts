import type { Tx } from './db-lock'

/** Markdown nodes whose `attrs.pageId` points at another page. */
const LINK_NODES = new Set(['pageLink', 'csvEmbed', 'chartEmbed', 'scriptRun'])

type DocNode = { type?: unknown; attrs?: unknown; content?: unknown }

/**
 * Points the page links and embeds in a stored Markdown doc at new page ids, leaving ids that are
 * not in `ids` alone. Returns `content` itself when it is not a doc or nothing changed.
 */
export function remapPageIds(content: string, ids: ReadonlyMap<string, string>): string {
  if (ids.size === 0 || !content.includes('pageId')) return content
  let doc: DocNode
  try {
    doc = JSON.parse(content) as DocNode
  } catch {
    return content
  }
  if (!doc || typeof doc !== 'object' || doc.type !== 'doc') return content
  let changed = false
  const visit = (node: DocNode): void => {
    if (!node || typeof node !== 'object') return
    if (typeof node.type === 'string' && LINK_NODES.has(node.type)) {
      const attrs = node.attrs as { pageId?: unknown } | null | undefined
      const next = attrs && typeof attrs.pageId === 'string' ? ids.get(attrs.pageId) : undefined
      if (attrs && next !== undefined && next !== attrs.pageId) {
        attrs.pageId = next
        changed = true
      }
    }
    if (Array.isArray(node.content)) for (const child of node.content) visit(child as DocNode)
  }
  visit(doc)
  return changed ? JSON.stringify(doc) : content
}

type LinkedPage = { id: string; type: string; content: string; description: string }

/** Points the links in freshly copied pages at the copies: Markdown content and every description. */
export async function relinkPages(
  tx: Tx,
  pages: LinkedPage[],
  ids: ReadonlyMap<string, string>
): Promise<void> {
  for (const page of pages) {
    const content = page.type === 'markdown' ? remapPageIds(page.content, ids) : page.content
    const description = remapPageIds(page.description, ids)
    if (content === page.content && description === page.description) continue
    await tx.page.update({ where: { id: page.id }, data: { content, description } })
  }
}
