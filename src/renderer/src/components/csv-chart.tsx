import { useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import {
  ChartArea,
  ChartBarBig,
  ChartColumn,
  ChartLine,
  ChartPie,
  ChartScatter,
  Check,
  Copy,
  Donut
} from 'lucide-react'
import type { IconColorId } from '@shared/icons'
import { ICON_ACCENT } from '@shared/icons'
import { parseCsv } from '@shared/csv'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import {
  CHART_AGGREGATES,
  CHART_KINDS,
  MAX_SLICES,
  axisLabels,
  buildScatter,
  buildSeries,
  chartScale,
  defaultChartSpec,
  formatTick,
  inspectColumns,
  pieSlices,
  rangeScale,
  scaleFraction,
  seriesNames,
  stackSeries,
  type ChartAggregate,
  type ChartColumn as ColumnInfo,
  type ChartData,
  type ChartKind,
  type ChartSpec,
  type ScatterPoint
} from '@/lib/chart-data'
import { copyChartImage } from '@/lib/chart-image'
import { useTheme } from '@/components/theme-provider'
import { errorText, showError } from '@/lib/notify'
import { cn } from '@/lib/utils'

const KIND_META: Record<ChartKind, { label: string; icon: typeof ChartColumn }> = {
  bar: { label: 'Bar', icon: ChartColumn },
  line: { label: 'Line', icon: ChartLine },
  area: { label: 'Area', icon: ChartArea },
  pie: { label: 'Pie', icon: ChartPie },
  donut: { label: 'Donut', icon: Donut },
  scatter: { label: 'Scatter', icon: ChartScatter }
}

const AGGREGATE_LABEL: Record<ChartAggregate, string> = {
  sum: 'Sum',
  avg: 'Average',
  count: 'Count',
  min: 'Min',
  max: 'Max'
}

// Series after the first take these, skipping the page's own accent.
const SERIES_ORDER: IconColorId[] = [
  'sky',
  'amber',
  'rose',
  'sage',
  'lilac',
  'peach',
  'mint',
  'indigo',
  'blush',
  'slate'
]

/** Series colours: the page accent first. Dark pages get lighter ones so marks stand out. */
function seriesColors(accent: IconColorId, count: number, dark: boolean): string[] {
  const rest = SERIES_ORDER.filter((id) => id !== accent)
  return Array.from({ length: count }, (_, index) => {
    const base = index === 0 ? ICON_ACCENT[accent] : ICON_ACCENT[rest[(index - 1) % rest.length]]
    return dark ? `color-mix(in oklab, ${base} 68%, white)` : base
  })
}

export function CsvChart({
  content,
  spec,
  onSpecChange,
  accent,
  height = 280,
  compact = false
}: {
  content: string
  spec?: Partial<ChartSpec>
  onSpecChange?: (spec: ChartSpec) => void
  accent: IconColorId
  height?: number
  compact?: boolean
}): React.JSX.Element {
  const grid = useMemo(() => parseCsv(content), [content])
  const columns = useMemo(() => inspectColumns(grid), [grid])
  const inferred = useMemo(() => defaultChartSpec(columns), [columns])
  const svgRef = useRef<SVGSVGElement>(null)
  const has = (name: string | undefined): name is string =>
    Boolean(name) && columns.some((column) => column.name === name)
  const resolved: ChartSpec = {
    kind: spec?.kind && CHART_KINDS.includes(spec.kind) ? spec.kind : inferred.kind,
    x: has(spec?.x) ? spec.x : inferred.x,
    y: has(spec?.y) ? spec.y : inferred.y,
    series: (spec?.series ?? []).filter(has),
    aggregate: spec?.aggregate ?? 'sum',
    stacked: Boolean(spec?.stacked),
    horizontal: Boolean(spec?.horizontal)
  }
  const kind = resolved.kind
  const pie = kind === 'pie' || kind === 'donut'
  const seriesKey = (resolved.series ?? []).join('\n')
  const names = useMemo(
    () =>
      pie
        ? [resolved.y].filter(Boolean)
        : seriesNames({ y: resolved.y, series: seriesKey ? seriesKey.split('\n') : [] }),
    [pie, resolved.y, seriesKey]
  )
  const data = useMemo(
    () => buildSeries(grid, resolved.x, names, resolved.aggregate),
    [grid, names, resolved.aggregate, resolved.x]
  )
  const scatter = useMemo(
    () => (kind === 'scatter' ? buildScatter(grid, resolved.x, names) : []),
    [grid, kind, names, resolved.x]
  )
  const xColumn = columns.find((column) => column.name === resolved.x)
  const numeric = columns.filter((column) => column.kind === 'number')
  const xOptions =
    kind === 'scatter'
      ? columns.filter((column) => column.kind !== 'text')
      : columns.filter((column) => column.kind !== 'number' || column.name !== resolved.y)
  const { theme } = useTheme()
  const colors = seriesColors(accent, Math.max(names.length, MAX_SLICES), theme === 'dark')

  function patch(next: Partial<ChartSpec>): void {
    const merged = { ...resolved, ...next }
    const clean: ChartSpec = { kind: merged.kind, x: merged.x, y: merged.y }
    if (merged.series && merged.series.length > 0) clean.series = merged.series
    if (merged.aggregate && merged.aggregate !== 'sum') clean.aggregate = merged.aggregate
    if (merged.stacked) clean.stacked = true
    if (merged.horizontal) clean.horizontal = true
    onSpecChange?.(clean)
  }

  const toggleSeries = (name: string): void => {
    const current = seriesNames(resolved)
    const next = current.includes(name)
      ? current.filter((item) => item !== name)
      : [...current, name]
    if (next.length === 0) return
    patch({ y: next[0], series: next.slice(1) })
  }

  const copyImage = (): void => {
    const svg = svgRef.current
    if (!svg) return
    const background = getComputedStyle(document.documentElement).getPropertyValue('--paper')
    copyChartImage(svg, background.trim() || '#fff')
      .then(() => toast('Copied the chart as an image'))
      .catch((cause) => showError(errorText(cause, 'Could not copy the chart')))
  }

  const empty =
    kind === 'scatter'
      ? scatter.every((item) => item.points.length === 0)
      : data.labels.length === 0
  const KindIcon = KIND_META[kind].icon

  return (
    <div
      className="paper-chart flex min-h-0 flex-1 flex-col"
      style={{ '--page-accent': ICON_ACCENT[accent] } as React.CSSProperties}
    >
      {onSpecChange ? (
        <div
          className={cn('flex flex-wrap items-center gap-1', compact ? 'px-2 py-1.5' : 'px-4 py-2')}
        >
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" size="sm" variant="ghost" className="h-7 gap-1.5 px-2">
                <KindIcon className="size-3.5" />
                <span className="text-[12px]">{KIND_META[kind].label}</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-40">
              {CHART_KINDS.map((id) => {
                const Icon = KIND_META[id].icon
                return (
                  <DropdownMenuItem key={id} onSelect={() => patch({ kind: id })}>
                    <Icon className="size-4 text-muted-foreground" />
                    {KIND_META[id].label}
                    {id === kind ? <Check className="ml-auto size-3.5" /> : null}
                  </DropdownMenuItem>
                )
              })}
            </DropdownMenuContent>
          </DropdownMenu>
          <ColumnPick
            label={pie ? 'Label' : 'X'}
            value={resolved.x}
            options={xOptions.map((column) => column.name)}
            onChange={(x) => patch({ x })}
          />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 max-w-[14rem] gap-1.5 px-2"
              >
                <span className="text-[10px] tracking-wide text-muted-foreground uppercase">
                  {pie ? 'Value' : 'Y'}
                </span>
                <span className="truncate font-mono text-[12px]">
                  {names.length > 0 ? names.join(', ') : '—'}
                </span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-52">
              {numeric.length === 0 ? (
                <DropdownMenuItem disabled>No number columns</DropdownMenuItem>
              ) : pie ? (
                numeric.map((column) => (
                  <DropdownMenuItem key={column.name} onSelect={() => patch({ y: column.name })}>
                    <span className="truncate">{column.name}</span>
                    {column.name === resolved.y ? <Check className="ml-auto size-3.5" /> : null}
                  </DropdownMenuItem>
                ))
              ) : (
                <>
                  <DropdownMenuLabel className="text-[11px] font-normal text-muted-foreground">
                    Series
                  </DropdownMenuLabel>
                  {numeric.map((column) => (
                    <DropdownMenuCheckboxItem
                      key={column.name}
                      checked={names.includes(column.name)}
                      onSelect={(event) => event.preventDefault()}
                      onCheckedChange={() => toggleSeries(column.name)}
                    >
                      <span className="truncate">{column.name}</span>
                    </DropdownMenuCheckboxItem>
                  ))}
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
          {kind !== 'scatter' ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" size="sm" variant="ghost" className="h-7 gap-1.5 px-2">
                  <span className="text-[10px] tracking-wide text-muted-foreground uppercase">
                    By
                  </span>
                  <span className="text-[12px]">
                    {AGGREGATE_LABEL[resolved.aggregate ?? 'sum']}
                  </span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-36">
                {CHART_AGGREGATES.map((id) => (
                  <DropdownMenuItem key={id} onSelect={() => patch({ aggregate: id })}>
                    {AGGREGATE_LABEL[id]}
                    {id === resolved.aggregate ? <Check className="ml-auto size-3.5" /> : null}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
          {kind === 'bar' || kind === 'area' ? (
            <Toggle
              label="Stacked"
              on={Boolean(resolved.stacked)}
              disabled={names.length < 2}
              onChange={(stacked) => patch({ stacked })}
            />
          ) : null}
          {kind === 'bar' ? (
            <Toggle
              label="Sideways"
              icon={ChartBarBig}
              on={Boolean(resolved.horizontal)}
              onChange={(horizontal) => patch({ horizontal })}
            />
          ) : null}
          <div className="flex-1" />
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 gap-1.5 px-2 text-muted-foreground"
            disabled={empty}
            onClick={copyImage}
          >
            <Copy className="size-3.5" />
            <span className="text-[12px]">Copy image</span>
          </Button>
        </div>
      ) : null}

      <div className={cn('min-h-0 flex-1', compact ? 'px-2 pb-2' : 'px-6 pb-6')}>
        {empty ? (
          <p className="px-2 py-8 text-sm text-muted-foreground">
            {kind === 'scatter'
              ? 'Pick a number or date column for X and a number column for Y.'
              : 'Pick a category and a number column to draw a chart.'}
          </p>
        ) : (
          <>
            <ChartCanvas
              svgRef={svgRef}
              data={data}
              scatter={scatter}
              spec={resolved}
              colors={colors}
              xKind={xColumn?.kind ?? 'text'}
              height={height}
            />
            {data.hidden > 0 && kind !== 'scatter' ? (
              <p className="px-1 pt-1 text-[11px] text-muted-foreground">
                Showing the first {data.labels.length.toLocaleString()} of{' '}
                {(data.labels.length + data.hidden).toLocaleString()} {resolved.x} values.
              </p>
            ) : null}
          </>
        )}
      </div>
    </div>
  )
}

function Toggle({
  label,
  on,
  disabled,
  icon: Icon,
  onChange
}: {
  label: string
  on: boolean
  disabled?: boolean
  icon?: typeof ChartColumn
  onChange: (on: boolean) => void
}): React.JSX.Element {
  return (
    <Button
      type="button"
      size="sm"
      variant={on ? 'secondary' : 'ghost'}
      aria-pressed={on}
      disabled={disabled}
      className="h-7 gap-1.5 px-2 text-[12px]"
      onClick={() => onChange(!on)}
    >
      {Icon ? <Icon className="size-3.5" /> : null}
      {label}
    </Button>
  )
}

function ColumnPick({
  label,
  value,
  options,
  onChange
}: {
  label: string
  value: string
  options: string[]
  onChange: (value: string) => void
}): React.JSX.Element {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" size="sm" variant="ghost" className="h-7 max-w-[11rem] gap-1.5 px-2">
          <span className="text-[10px] tracking-wide text-muted-foreground uppercase">{label}</span>
          <span className="truncate font-mono text-[12px]">{value || '—'}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 overflow-y-auto">
        {options.length === 0 ? (
          <DropdownMenuItem disabled>No columns</DropdownMenuItem>
        ) : (
          options.map((option) => (
            <DropdownMenuItem key={option} onSelect={() => onChange(option)}>
              {option}
              {option === value ? <Check className="ml-auto size-3.5" /> : null}
            </DropdownMenuItem>
          ))
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

const WIDTH = 720

type Hover = { index: number; series?: number; x: number; y: number } | null

function ChartCanvas({
  svgRef,
  data,
  scatter,
  spec,
  colors,
  xKind,
  height
}: {
  svgRef: React.RefObject<SVGSVGElement | null>
  data: ChartData
  scatter: Array<{ name: string; points: ScatterPoint[] }>
  spec: ChartSpec
  colors: string[]
  xKind: ColumnInfo['kind']
  height: number
}): React.JSX.Element {
  const [hover, setHover] = useState<Hover>(null)
  const kind = spec.kind
  const legend =
    kind === 'pie' || kind === 'donut' ? null : data.series.length > 1 || scatter.length > 1
  const names =
    kind === 'scatter' ? scatter.map((item) => item.name) : data.series.map((s) => s.name)

  let body: React.JSX.Element
  let tip: React.ReactNode = null
  if (kind === 'pie' || kind === 'donut') {
    const result = pieChart({
      data,
      colors,
      height,
      donut: kind === 'donut',
      showTotal: spec.aggregate === 'sum' || spec.aggregate === 'count' || !spec.aggregate,
      hover,
      setHover
    })
    body = result.body
    tip = result.tip
  } else if (kind === 'scatter') {
    const result = scatterChart({
      scatter,
      colors,
      height,
      xKind,
      legend: Boolean(legend),
      hover,
      setHover
    })
    body = result.body
    tip = result.tip
  } else {
    const result = categoryChart({
      data,
      spec,
      colors,
      height,
      xKind,
      legend: Boolean(legend),
      hover,
      setHover
    })
    body = result.body
    tip = result.tip
  }

  return (
    <div className="relative h-full min-h-[180px] w-full">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${WIDTH} ${height}`}
        className="h-full w-full"
        role="img"
        aria-label="Chart"
        fontFamily="Inter Variable, ui-sans-serif, system-ui, sans-serif"
        onMouseLeave={() => setHover(null)}
      >
        {body}
        {legend ? <Legend names={names} colors={colors} /> : null}
      </svg>
      {tip ? (
        <div className="pointer-events-none absolute top-2 right-3 max-w-[60%] rounded-md bg-paper/95 px-2 py-1 text-[12px] shadow-sm">
          {tip}
        </div>
      ) : null}
    </div>
  )
}

function Legend({ names, colors }: { names: string[]; colors: string[] }): React.JSX.Element {
  const labels = names.map((name) => (name.length > 18 ? `${name.slice(0, 17)}…` : name))
  const starts = labels.map((_, index) =>
    labels.slice(0, index).reduce((x, label) => x + 22 + label.length * 6.2, 48)
  )
  return (
    <g>
      {labels.map((label, index) => (
        <g key={names[index]} transform={`translate(${starts[index]} 10)`}>
          <rect width="9" height="9" rx="2" fill={colors[index]} />
          <text x="14" y="8" fontSize="10" className="fill-muted-foreground">
            {label}
          </text>
        </g>
      ))}
    </g>
  )
}

function TipRows({
  title,
  rows
}: {
  title: string
  rows: Array<{ color: string; name: string; value: string }>
}): React.JSX.Element {
  return (
    <>
      <div className="mb-0.5 text-muted-foreground">{title}</div>
      {rows.map((row) => (
        <div key={row.name} className="flex items-center gap-1.5">
          <span className="size-2 shrink-0 rounded-sm" style={{ background: row.color }} />
          <span className="truncate">{row.name}</span>
          <span className="ml-auto pl-3 font-mono">{row.value}</span>
        </div>
      ))}
    </>
  )
}

type Part = { body: React.JSX.Element; tip: React.ReactNode }

function categoryChart({
  data,
  spec,
  colors,
  height,
  xKind,
  legend,
  hover,
  setHover
}: {
  data: ChartData
  spec: ChartSpec
  colors: string[]
  height: number
  xKind: ColumnInfo['kind']
  legend: boolean
  hover: Hover
  setHover: (hover: Hover) => void
}): Part {
  const kind = spec.kind
  const horizontal = kind === 'bar' && Boolean(spec.horizontal)
  const stacked =
    Boolean(spec.stacked) && (kind === 'bar' || kind === 'area') && data.series.length > 1
  const count = data.labels.length
  const labels = axisLabels(data.labels, xKind)
  const stacks = stacked ? stackSeries(data.series) : null
  const values = stacks
    ? stacks.flatMap((item) => item.map(([, to]) => to))
    : data.series.flatMap((item) => item.values.filter((value): value is number => value !== null))
  const scale = chartScale(values)
  const pad = {
    top: legend ? 30 : 16,
    right: 12,
    bottom: horizontal ? 24 : 32,
    left: horizontal ? 92 : 44
  }
  const innerW = WIDTH - pad.left - pad.right
  const innerH = height - pad.top - pad.bottom
  const along = horizontal ? innerH : innerW
  const band = along / Math.max(1, count)
  const pos = (index: number): number => {
    if (kind === 'bar') return band * index + band / 2
    return count === 1 ? along / 2 : (index / (count - 1)) * along
  }
  const valueAt = (value: number): number =>
    horizontal
      ? pad.left + scaleFraction(scale, value) * innerW
      : pad.top + innerH - scaleFraction(scale, value) * innerH
  const zero = valueAt(0)
  const step = Math.max(1, Math.ceil(count / (horizontal ? Math.floor(innerH / 16) : 7)))
  const groups = stacked ? 1 : data.series.length
  const barSize = Math.max(2, Math.min(36, (band * 0.68) / Math.max(1, groups)))

  const grid = scale.ticks.map((tick) =>
    horizontal ? (
      <g key={tick}>
        <line
          x1={valueAt(tick)}
          x2={valueAt(tick)}
          y1={pad.top}
          y2={pad.top + innerH}
          stroke="currentColor"
          className={tick === 0 && scale.min < 0 ? 'text-border' : 'text-border/70'}
        />
        <text
          x={valueAt(tick)}
          y={height - 8}
          textAnchor="middle"
          fontSize="10"
          className="fill-muted-foreground"
        >
          {formatTick(tick, scale.step)}
        </text>
      </g>
    ) : (
      <g key={tick}>
        <line
          x1={pad.left}
          x2={WIDTH - pad.right}
          y1={valueAt(tick)}
          y2={valueAt(tick)}
          stroke="currentColor"
          className={tick === 0 && scale.min < 0 ? 'text-border' : 'text-border/70'}
        />
        <text
          x={pad.left - 8}
          y={valueAt(tick) + 3}
          textAnchor="end"
          fontSize="10"
          className="fill-muted-foreground"
        >
          {formatTick(tick, scale.step)}
        </text>
      </g>
    )
  )

  const axis = data.labels.map((_, index) =>
    index % step === 0 || index === count - 1 ? (
      horizontal ? (
        <text
          key={`label-${index}`}
          x={pad.left - 8}
          y={pad.top + pos(index) + 3}
          textAnchor="end"
          fontSize="10"
          className="fill-muted-foreground"
        >
          {labels[index]}
        </text>
      ) : (
        <text
          key={`label-${index}`}
          x={pad.left + pos(index)}
          y={height - 10}
          textAnchor="middle"
          fontSize="10"
          className="fill-muted-foreground"
        >
          {labels[index]}
        </text>
      )
    ) : null
  )

  const marks: React.JSX.Element[] = []
  if (kind === 'bar') {
    data.series.forEach((item, s) => {
      item.values.forEach((value, index) => {
        if (value === null) return
        const [from, to] = stacks ? stacks[s][index] : [0, value]
        const a = valueAt(from)
        const b = valueAt(to)
        const offset = stacked ? -barSize / 2 : -((groups * barSize) / 2) + s * barSize
        const center = pos(index) + offset
        const faded = hover !== null && hover.index !== index
        marks.push(
          horizontal ? (
            <rect
              key={`${s}-${index}`}
              x={Math.min(a, b)}
              y={pad.top + center}
              width={Math.max(0.5, Math.abs(b - a))}
              height={Math.max(1, barSize - (groups > 1 && !stacked ? 1 : 0))}
              rx="2"
              fill={colors[s]}
              fillOpacity={faded ? 0.45 : 0.85}
            />
          ) : (
            <rect
              key={`${s}-${index}`}
              x={pad.left + center}
              y={Math.min(a, b)}
              width={Math.max(1, barSize - (groups > 1 && !stacked ? 1 : 0))}
              height={Math.max(0.5, Math.abs(b - a))}
              rx="2"
              fill={colors[s]}
              fillOpacity={faded ? 0.45 : 0.85}
            />
          )
        )
      })
    })
  } else {
    data.series.forEach((item, s) => {
      const points = item.values
        .map((value, index) => {
          if (value === null && !stacks) return null
          const top = stacks ? stacks[s][index][1] : (value as number)
          const base = stacks ? stacks[s][index][0] : 0
          return { x: pad.left + pos(index), y: valueAt(top), base: valueAt(base), index }
        })
        .filter(
          (point): point is { x: number; y: number; base: number; index: number } => point !== null
        )
      if (points.length === 0) return
      const line = points
        .map((point, i) => `${i === 0 ? 'M' : 'L'} ${point.x} ${point.y}`)
        .join(' ')
      if (kind === 'area') {
        const back = [...points]
          .reverse()
          .map((point) => `L ${point.x} ${stacks ? point.base : zero}`)
          .join(' ')
        marks.push(
          <path
            key={`area-${s}`}
            d={`${line} ${back} Z`}
            fill={colors[s]}
            fillOpacity={stacked ? 0.5 : 0.16}
          />
        )
      }
      marks.push(
        <path
          key={`line-${s}`}
          d={line}
          fill="none"
          stroke={colors[s]}
          strokeWidth="2"
          strokeLinejoin="round"
        />
      )
      if (points.length <= 120) {
        points.forEach((point) =>
          marks.push(
            <circle
              key={`dot-${s}-${point.index}`}
              cx={point.x}
              cy={point.y}
              r={hover?.index === point.index ? 4.5 : 2.5}
              fill={colors[s]}
            />
          )
        )
      }
    })
  }

  const hits = data.labels.map((_, index) =>
    horizontal ? (
      <rect
        key={`hit-${index}`}
        x={pad.left}
        y={pad.top + band * index}
        width={innerW}
        height={Math.max(band, 4)}
        fill="transparent"
        onMouseEnter={() => setHover({ index, x: 0, y: 0 })}
      />
    ) : (
      <rect
        key={`hit-${index}`}
        x={pad.left + pos(index) - (kind === 'bar' ? band : innerW / Math.max(1, count - 1)) / 2}
        y={pad.top}
        width={Math.max(kind === 'bar' ? band : innerW / Math.max(1, count - 1), 4)}
        height={innerH}
        fill="transparent"
        onMouseEnter={() => setHover({ index, x: 0, y: 0 })}
      />
    )
  )

  const guide =
    hover !== null && kind !== 'bar' ? (
      <line
        x1={pad.left + pos(hover.index)}
        x2={pad.left + pos(hover.index)}
        y1={pad.top}
        y2={pad.top + innerH}
        stroke="currentColor"
        className="text-border"
      />
    ) : null

  const tip =
    hover !== null && data.labels[hover.index] !== undefined ? (
      <TipRows
        title={data.labels[hover.index]}
        rows={data.series.map((item, s) => ({
          color: colors[s],
          name: item.name,
          value:
            item.values[hover.index] === null ? '–' : formatTick(item.values[hover.index] as number)
        }))}
      />
    ) : null

  return {
    body: (
      <g>
        {grid}
        {axis}
        {guide}
        {marks}
        {hits}
      </g>
    ),
    tip
  }
}

function pieChart({
  data,
  colors,
  height,
  donut,
  showTotal,
  hover,
  setHover
}: {
  data: ChartData
  colors: string[]
  height: number
  donut: boolean
  /** Sums and counts add up; averages and extremes do not. */
  showTotal: boolean
  hover: Hover
  setHover: (hover: Hover) => void
}): Part {
  const slices = pieSlices(data.labels, data.series[0]?.values ?? [])
  const total = slices.reduce((sum, slice) => sum + slice.value, 0)
  const palette = colors
  const radius = Math.max(40, Math.min(height / 2 - 16, 130))
  const cx = 40 + radius
  const cy = height / 2
  const inner = donut ? radius * 0.58 : 0
  let angle = -Math.PI / 2
  const paths = slices.map((slice, index) => {
    const sweep = total > 0 ? (slice.value / total) * Math.PI * 2 : 0
    const start = angle
    const end = angle + sweep
    angle = end
    const out = hover?.index === index ? 6 : 0
    const mid = (start + end) / 2
    const dx = Math.cos(mid) * out
    const dy = Math.sin(mid) * out
    const point = (r: number, a: number): string =>
      `${cx + dx + Math.cos(a) * r} ${cy + dy + Math.sin(a) * r}`
    const large = sweep > Math.PI ? 1 : 0
    const full = sweep >= Math.PI * 2 - 1e-6
    const d = full
      ? `M ${point(radius, 0)} A ${radius} ${radius} 0 1 1 ${point(radius, Math.PI)} A ${radius} ${radius} 0 1 1 ${point(radius, 0)} Z` +
        (inner
          ? ` M ${point(inner, 0)} A ${inner} ${inner} 0 1 0 ${point(inner, Math.PI)} A ${inner} ${inner} 0 1 0 ${point(inner, 0)} Z`
          : '')
      : inner
        ? `M ${point(radius, start)} A ${radius} ${radius} 0 ${large} 1 ${point(radius, end)} L ${point(inner, end)} A ${inner} ${inner} 0 ${large} 0 ${point(inner, start)} Z`
        : `M ${cx + dx} ${cy + dy} L ${point(radius, start)} A ${radius} ${radius} 0 ${large} 1 ${point(radius, end)} Z`
    return (
      <path
        key={slice.label}
        d={d}
        fill={palette[index]}
        fillRule="evenodd"
        stroke="var(--paper)"
        strokeWidth="1.5"
        onMouseEnter={() => setHover({ index, x: 0, y: 0 })}
      />
    )
  })
  const legendX = cx + radius + 40
  const legend = slices.map((slice, index) => {
    const share = total > 0 ? Math.round((slice.value / total) * 1000) / 10 : 0
    const label = slice.label.length > 28 ? `${slice.label.slice(0, 27)}…` : slice.label
    return (
      <g
        key={`legend-${slice.label}`}
        transform={`translate(${legendX} ${cy - (slices.length * 20) / 2 + index * 20})`}
        onMouseEnter={() => setHover({ index, x: 0, y: 0 })}
      >
        <rect width="10" height="10" rx="2" fill={palette[index]} />
        <text x="16" y="9" fontSize="11" className="fill-foreground">
          {label}
        </text>
        <text x="260" y="9" fontSize="11" textAnchor="end" className="fill-muted-foreground">
          {formatTick(slice.value)} · {share}%
        </text>
      </g>
    )
  })
  const active = hover !== null ? slices[hover.index] : undefined
  return {
    body: (
      <g>
        {paths}
        {donut && showTotal ? (
          <text x={cx} y={cy + 4} textAnchor="middle" fontSize="13" className="fill-foreground">
            {formatTick(total)}
          </text>
        ) : null}
        {legend}
      </g>
    ),
    tip: active ? (
      <TipRows
        title={active.label}
        rows={[
          {
            color: palette[hover?.index ?? 0],
            name: data.series[0]?.name ?? '',
            value: `${formatTick(active.value)} (${total > 0 ? Math.round((active.value / total) * 1000) / 10 : 0}%)`
          }
        ]}
      />
    ) : null
  }
}

function scatterChart({
  scatter,
  colors,
  height,
  xKind,
  legend,
  hover,
  setHover
}: {
  scatter: Array<{ name: string; points: ScatterPoint[] }>
  colors: string[]
  height: number
  xKind: ColumnInfo['kind']
  legend: boolean
  hover: Hover
  setHover: (hover: Hover) => void
}): Part {
  const all = scatter.flatMap((item) => item.points)
  const xs = rangeScale(all.map((point) => point.x))
  const ys = rangeScale(
    all.map((point) => point.y),
    4
  )
  const pad = { top: legend ? 30 : 16, right: 16, bottom: 32, left: 48 }
  const innerW = WIDTH - pad.left - pad.right
  const innerH = height - pad.top - pad.bottom
  const xAt = (value: number): number => pad.left + scaleFraction(xs, value) * innerW
  const yAt = (value: number): number => pad.top + innerH - scaleFraction(ys, value) * innerH
  const xLabel = (value: number): string =>
    xKind === 'date' && Number.isFinite(value)
      ? new Date(value).toISOString().slice(0, 10)
      : formatTick(value, xs.step)
  const active =
    hover !== null && hover.series !== undefined
      ? scatter[hover.series]?.points[hover.index]
      : undefined
  return {
    body: (
      <g>
        {ys.ticks.map((tick) => (
          <g key={`y-${tick}`}>
            <line
              x1={pad.left}
              x2={WIDTH - pad.right}
              y1={yAt(tick)}
              y2={yAt(tick)}
              stroke="currentColor"
              className="text-border/70"
            />
            <text
              x={pad.left - 8}
              y={yAt(tick) + 3}
              textAnchor="end"
              fontSize="10"
              className="fill-muted-foreground"
            >
              {formatTick(tick, ys.step)}
            </text>
          </g>
        ))}
        {xs.ticks.map((tick) => (
          <text
            key={`x-${tick}`}
            x={xAt(tick)}
            y={height - 10}
            textAnchor="middle"
            fontSize="10"
            className="fill-muted-foreground"
          >
            {xLabel(tick)}
          </text>
        ))}
        {scatter.map((item, s) =>
          item.points.map((point, index) => (
            <circle
              key={`${s}-${index}`}
              cx={xAt(point.x)}
              cy={yAt(point.y)}
              r={hover?.series === s && hover.index === index ? 5 : 3}
              fill={colors[s]}
              fillOpacity={0.7}
              onMouseEnter={() => setHover({ index, series: s, x: 0, y: 0 })}
            />
          ))
        )}
      </g>
    ),
    tip:
      active && hover?.series !== undefined ? (
        <TipRows
          title={active.label}
          rows={[
            {
              color: colors[hover.series],
              name: scatter[hover.series].name,
              value: formatTick(active.y)
            }
          ]}
        />
      ) : null
  }
}
