import { useRef, useState } from 'react'
import { ChartColumn, Table2 } from 'lucide-react'
import type { Page } from '@shared/api'
import { CsvChart } from '@/components/csv-chart'
import { CsvEditor, type CsvGridHandle } from '@/components/csv-editor'
import { CsvTools } from '@/components/csv-tools'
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
  const grid = useRef<CsvGridHandle>(null)

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden border-t border-border/50">
      <EditorBar type="csv">
        {view === 'table' ? <CsvTools grid={grid} locked={locked} /> : null}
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
        <CsvEditor
          ref={grid}
          variant="page"
          storageKey={page.id}
          active={active}
          content={source}
          readOnly={locked}
          lockHint="This page is locked. Unlock it to edit."
          onChange={onChange}
        />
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
