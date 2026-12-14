import { useState } from 'react'
import { ChartColumn, Table2 } from 'lucide-react'
import type { Page } from '@shared/api'
import { CsvChart } from '@/components/csv-chart'
import { CsvEditor } from '@/components/csv-editor'
import { EditorBar, Segmented } from '@/components/editor-bar'
import { loadChartSpec, saveChartSpec, type ChartSpec } from '@/lib/chart-data'

type CsvView = 'table' | 'chart'

/** A CSV page under its header: the bar with Table / Chart, then the grid or the chart. */
export function CsvPane({
  page,
  active,
  locked,
  source,
  onChange
}: {
  page: Page
  active: boolean
  locked: boolean
  source: string
  onChange: (content: string) => void
}): React.JSX.Element {
  const [view, setView] = useState<CsvView>(() =>
    window.localStorage.getItem(`paper.csvView.${page.id}`) === 'chart' ? 'chart' : 'table'
  )
  const [chartSpec, setChartSpec] = useState<ChartSpec | null>(() => loadChartSpec(page.id))

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden border-t border-border/50">
      <EditorBar type="csv">
        <Segmented
          value={view}
          options={[
            { id: 'table', label: 'Table', icon: Table2 },
            { id: 'chart', label: 'Chart', icon: ChartColumn }
          ]}
          onChange={(id) => {
            setView(id)
            window.localStorage.setItem(`paper.csvView.${page.id}`, id)
          }}
        />
      </EditorBar>
      {view === 'table' ? (
        <CsvEditor active={active} content={source} readOnly={locked} onChange={onChange} />
      ) : (
        <CsvChart
          content={source}
          spec={chartSpec ?? undefined}
          accent={page.iconColor}
          height={320}
          onSpecChange={(next) => {
            setChartSpec(next)
            saveChartSpec(page.id, next)
          }}
        />
      )}
    </div>
  )
}
