import { useEffect, useMemo, useState } from 'react'
import { Node, mergeAttributes } from '@tiptap/core'
import { NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react'
import type { ReactNodeViewProps } from '@tiptap/react'
import type { Page } from '@shared/api'
import { parseCsv } from '@shared/csv'
import { displayTitle } from '@shared/titles'
import { CsvChart } from '@/components/csv-chart'
import { IconBadge } from '@/components/icon-picker'
import { PagePickList } from '@/components/page-picker'
import { TypeBadge } from '@/components/type-badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  CHART_AGGREGATES,
  defaultChartSpec,
  inspectColumns,
  parseSeriesAttr,
  seriesAttr,
  type ChartAggregate,
  type ChartKind,
  type ChartSpec
} from '@/lib/chart-data'
import { api } from '@/lib/rpc'
import { filterPageHits, findPageHit } from '@/lib/pages'
import { wantsNewTab } from '@/lib/platform'
import { useWorkspace } from '@/lib/workspace'
import { useEditable } from '@/lib/use-editable'

const RESET = { kind: '', x: '', y: '', series: '', aggregate: '', stacked: '', horizontal: '' }

export const ChartEmbed = Node.create({
  name: 'chartEmbed',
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
      },
      kind: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-kind') || '',
        renderHTML: (attributes) => ({ 'data-kind': attributes.kind })
      },
      x: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-x') || '',
        renderHTML: (attributes) => ({ 'data-x': attributes.x })
      },
      y: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-y') || '',
        renderHTML: (attributes) => ({ 'data-y': attributes.y })
      },
      // More Y columns as a JSON list; empty for one series.
      series: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-series') || '',
        renderHTML: (attributes) => (attributes.series ? { 'data-series': attributes.series } : {})
      },
      aggregate: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-aggregate') || '',
        renderHTML: (attributes) =>
          attributes.aggregate ? { 'data-aggregate': attributes.aggregate } : {}
      },
      stacked: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-stacked') || '',
        renderHTML: (attributes) =>
          attributes.stacked ? { 'data-stacked': attributes.stacked } : {}
      },
      horizontal: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-horizontal') || '',
        renderHTML: (attributes) =>
          attributes.horizontal ? { 'data-horizontal': attributes.horizontal } : {}
      }
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-type="chartEmbed"]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'chartEmbed' })]
  },

  addNodeView() {
    return ReactNodeViewRenderer(ChartEmbedView)
  }
})

function ChartEmbedView({ node, updateAttributes, editor }: ReactNodeViewProps): React.JSX.Element {
  const { trees, pagesById, selectPage } = useWorkspace()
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

  useEffect(() => {
    if (!full || full.type !== 'csv') return
    const inferred = defaultChartSpec(inspectColumns(parseCsv(full.content)))
    const next = {
      kind: (node.attrs.kind as ChartKind) || inferred.kind,
      x: String(node.attrs.x || inferred.x),
      y: String(node.attrs.y || inferred.y)
    }
    if (next.kind === node.attrs.kind && next.x === node.attrs.x && next.y === node.attrs.y) return
    if (!next.x && !next.y) return
    updateAttributes(next)
  }, [full, node.attrs.kind, node.attrs.x, node.attrs.y, updateAttributes])

  const aggregate = String(node.attrs.aggregate || '') as ChartAggregate
  const spec: ChartSpec = {
    kind: (node.attrs.kind as ChartKind) || 'bar',
    x: String(node.attrs.x || ''),
    y: String(node.attrs.y || ''),
    series: parseSeriesAttr(node.attrs.series),
    aggregate: CHART_AGGREGATES.includes(aggregate) ? aggregate : undefined,
    stacked: node.attrs.stacked === 'true',
    horizontal: node.attrs.horizontal === 'true'
  }

  return (
    <NodeViewWrapper className="paper-chart-embed my-4 overflow-hidden rounded-lg border border-border/70">
      {!hit || hit.page.type !== 'csv' ? (
        <div className="p-2" contentEditable={false}>
          {canEdit ? (
            <>
              <p className="px-2 pt-1 pb-2 text-sm text-muted-foreground">Choose a CSV to chart.</p>
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search tables…"
                className="mb-1"
              />
              <PagePickList
                items={items}
                index={0}
                onPick={(item) => updateAttributes({ ...RESET, pageId: item.page.id })}
              />
            </>
          ) : (
            <p className="px-2 py-2 text-sm text-muted-foreground">Chart unavailable.</p>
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
            {canEdit ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => updateAttributes({ ...RESET, pageId: '' })}
              >
                Change
              </Button>
            ) : null}
          </div>
          {!full ? (
            <p className="px-3 py-3 text-sm text-muted-foreground">
              Open the table once to load a chart.
            </p>
          ) : (
            <CsvChart
              content={full.content}
              spec={spec}
              accent={hit.page.iconColor}
              height={220}
              compact
              onSpecChange={
                canEdit
                  ? (next) =>
                      updateAttributes({
                        kind: next.kind,
                        x: next.x,
                        y: next.y,
                        series: seriesAttr(next.series),
                        aggregate: next.aggregate ?? '',
                        stacked: next.stacked ? 'true' : '',
                        horizontal: next.horizontal ? 'true' : ''
                      })
                  : undefined
              }
            />
          )}
        </div>
      )}
    </NodeViewWrapper>
  )
}
