import { useEffect, useMemo, useState } from 'react'
import { Node, mergeAttributes } from '@tiptap/core'
import { NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react'
import type { ReactNodeViewProps } from '@tiptap/react'
import type { Page } from '@shared/api'
import { isGuideDataPageId } from '@shared/guide-data'
import { displayTitle } from '@shared/titles'
import { CsvEditor } from '@/components/csv-editor'
import { IconBadge } from '@/components/icon-picker'
import { PagePickList } from '@/components/page-picker'
import { filterPageHits, findPageHit } from '@/lib/pages'
import { TypeBadge } from '@/components/type-badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { errorText, showError } from '@/lib/notify'
import { api } from '@/lib/rpc'
import { wantsNewTab } from '@/lib/platform'
import { useWorkspace } from '@/lib/workspace'
import { useEditable } from '@/lib/use-editable'

export const CsvEmbed = Node.create({
  name: 'csvEmbed',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,

  addAttributes() {
    return {
      pageId: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-page-id') || '',
        renderHTML: (attributes) => ({ 'data-page-id': attributes.pageId })
      }
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-type="csvEmbed"]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'csvEmbed' })]
  },

  addNodeView() {
    return ReactNodeViewRenderer(CsvEmbedView)
  }
})

function CsvEmbedView({ node, updateAttributes, editor }: ReactNodeViewProps): React.JSX.Element {
  const { trees, pagesById, selectPage, savePageContent } = useWorkspace()
  const canEdit = useEditable(editor)
  const [query, setQuery] = useState('')
  const pageId = String(node.attrs.pageId || '')
  const hit = findPageHit(trees, pageId)
  const cached = pagesById[pageId]
  const [loaded, setLoaded] = useState<Page | null>(cached ?? null)
  const full = cached ?? loaded
  const items = useMemo(() => filterPageHits(trees, query, ['csv']), [query, trees])

  useEffect(() => {
    if (!pageId || cached) return
    void api.pages
      .get({ id: pageId })
      .then(setLoaded)
      .catch(() => setLoaded(null))
  }, [cached, pageId])

  const locked =
    !canEdit || isGuideDataPageId(pageId) || Boolean(full?.locked) || Boolean(hit?.page.locked)

  return (
    <NodeViewWrapper className="paper-csv-embed my-4 overflow-hidden rounded-lg border border-border/70">
      {!hit || hit.page.type !== 'csv' ? (
        <div className="p-2" contentEditable={false}>
          {canEdit ? (
            <>
              <p className="px-2 pt-1 pb-2 text-sm text-muted-foreground">
                Choose a CSV to preview.
              </p>
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search tables…"
                className="mb-1"
              />
              <PagePickList
                items={items}
                index={0}
                onPick={(item) => updateAttributes({ pageId: item.page.id })}
              />
            </>
          ) : (
            <p className="px-2 py-2 text-sm text-muted-foreground">CSV preview unavailable.</p>
          )}
        </div>
      ) : (
        <div contentEditable={false}>
          <div className="flex items-center gap-2 border-b border-border/60 px-3 py-2">
            <IconBadge icon={hit.page.icon} color={hit.page.iconColor} className="size-5" />
            <span className="min-w-0 flex-1 truncate text-sm font-medium">
              {displayTitle(hit.page.title)}
            </span>
            <TypeBadge type="csv" />
            {isGuideDataPageId(pageId) ? null : (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={(event) =>
                  void selectPage(hit.page.id, hit.spaceId, { newTab: wantsNewTab(event) })
                }
              >
                Open
              </Button>
            )}
          </div>
          {!full ? (
            <p className="px-3 py-3 text-sm text-muted-foreground">
              Open the table once to load a preview.
            </p>
          ) : (
            <div className="max-h-80 min-h-[12rem] min-w-0 overflow-hidden">
              <CsvEditor
                content={full.content}
                readOnly={locked}
                storageKey={pageId}
                lockHint={
                  canEdit && (full.locked || hit.page.locked)
                    ? 'This table is locked. Unlock it to edit.'
                    : undefined
                }
                onChange={(next) => {
                  if (locked) return
                  savePageContent(pageId, next).catch((cause) =>
                    showError(errorText(cause, 'Could not save the table'))
                  )
                }}
              />
            </div>
          )}
        </div>
      )}
    </NodeViewWrapper>
  )
}
