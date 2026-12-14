export type ChartKind = 'bar' | 'line' | 'area' | 'pie' | 'donut' | 'scatter'

/** How rows that share an X value become one value. */
export type ChartAggregate = 'sum' | 'avg' | 'count' | 'min' | 'max'

export type ChartSpec = {
  kind: ChartKind
  x: string
  /** The first Y column. */
  y: string
  /** More Y columns, drawn as more series. */
  series?: string[]
  aggregate?: ChartAggregate
  /** Bars and areas stack their series. */
  stacked?: boolean
  /** Bars run sideways. */
  horizontal?: boolean
}

export type ChartColumn = {
  name: string
  index: number
  kind: 'number' | 'date' | 'text'
}

export type ChartPoint = {
  label: string
  value: number
}

export const CHART_KINDS: ChartKind[] = ['bar', 'line', 'area', 'pie', 'donut', 'scatter']

export const CHART_AGGREGATES: ChartAggregate[] = ['sum', 'avg', 'count', 'min', 'max']

/** Most categories a chart draws; the rest are left out and counted. */
export const MAX_CATEGORIES = 400

/** Most slices a pie draws; smaller ones join "Other". */
export const MAX_SLICES = 8

export function parseNumber(value: string): number | null {
  const trimmed = value.trim().replace(/[$,]/g, '')
  if (!trimmed) return null
  const next = Number(trimmed)
  return Number.isFinite(next) ? next : null
}

function looksLikeDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}/.test(value.trim())
}

export function inspectColumns(grid: string[][]): ChartColumn[] {
  if (grid.length === 0) return []
  const [header, ...body] = grid
  return header.map((raw, index) => {
    const name = raw.trim() || `Column ${index + 1}`
    const samples = body
      .map((row) => (row[index] ?? '').trim())
      .filter((cell) => cell.length > 0)
      .slice(0, 32)
    const numeric = samples.filter((cell) => parseNumber(cell) !== null)
    const dates = samples.filter(looksLikeDate)
    let kind: ChartColumn['kind'] = 'text'
    if (samples.length > 0 && dates.length >= samples.length * 0.7) kind = 'date'
    else if (samples.length > 0 && numeric.length >= samples.length * 0.7) kind = 'number'
    return { name, index, kind }
  })
}

export function defaultChartSpec(columns: ChartColumn[]): ChartSpec {
  const y = columns.find((column) => column.kind === 'number')
  const x =
    columns.find((column) => column.kind === 'date') ??
    columns.find((column) => column.kind === 'text') ??
    columns.find((column) => column.name !== y?.name) ??
    columns[0]
  return {
    kind: x?.kind === 'date' ? 'line' : 'bar',
    x: x?.name ?? '',
    y: y?.name ?? ''
  }
}

export type ChartSeries = { name: string; values: Array<number | null> }

export type ChartData = {
  labels: string[]
  series: ChartSeries[]
  /** Categories past {@link MAX_CATEGORIES}, left out. */
  hidden: number
}

type Bucket = { sum: number; count: number; min: number; max: number }

function settle(bucket: Bucket | undefined, aggregate: ChartAggregate): number | null {
  if (!bucket) return null
  if (aggregate === 'count') return bucket.count
  if (bucket.count === 0) return null
  if (aggregate === 'avg') return bucket.sum / bucket.count
  if (aggregate === 'min') return bucket.min
  if (aggregate === 'max') return bucket.max
  return bucket.sum
}

/** The Y columns a spec draws, first one first, each once. */
export function seriesNames(spec: Pick<ChartSpec, 'y' | 'series'>): string[] {
  const names: string[] = []
  for (const name of [spec.y, ...(spec.series ?? [])]) {
    if (name && !names.includes(name)) names.push(name)
  }
  return names
}

/**
 * One value per X label for each Y column. Rows sharing a label are combined by `aggregate`
 * (sum by default; `count` counts rows with a value). Dates and numbers on X come in order;
 * text keeps the order it first shows up in.
 */
export function buildSeries(
  grid: string[][],
  xName: string,
  yNames: string[],
  aggregate: ChartAggregate = 'sum',
  limit = MAX_CATEGORIES
): ChartData {
  const columns = inspectColumns(grid)
  const x = columns.find((column) => column.name === xName)
  const ys = yNames
    .map((name) => columns.find((column) => column.name === name))
    .filter((column): column is ChartColumn => Boolean(column))
  if (!x || ys.length === 0 || grid.length < 2) return { labels: [], series: [], hidden: 0 }

  const groups = new Map<string, { sort: number; buckets: Array<Bucket | undefined> }>()
  for (let r = 1; r < grid.length; r += 1) {
    const row = grid[r]
    const label = (row[x.index] ?? '').trim()
    if (!label) continue
    let group = groups.get(label)
    ys.forEach((y, index) => {
      const value = parseNumber(row[y.index] ?? '')
      if (value === null) return
      if (!group) {
        const sort =
          x.kind === 'date'
            ? Date.parse(label) || 0
            : x.kind === 'number'
              ? (parseNumber(label) ?? 0)
              : groups.size
        group = { sort, buckets: [] }
        groups.set(label, group)
      }
      const bucket = group.buckets[index] ?? { sum: 0, count: 0, min: value, max: value }
      bucket.sum += value
      bucket.count += 1
      if (value < bucket.min) bucket.min = value
      if (value > bucket.max) bucket.max = value
      group.buckets[index] = bucket
    })
  }

  let entries = [...groups.entries()]
  if (x.kind === 'date' || x.kind === 'number') entries.sort((a, b) => a[1].sort - b[1].sort)
  const hidden = Math.max(0, entries.length - limit)
  if (hidden > 0) entries = entries.slice(0, limit)
  const series = ys.map((y, index) => ({
    name: y.name,
    values: entries.map(([, group]) => {
      const value = settle(group.buckets[index], aggregate)
      return value !== null && Number.isFinite(value) ? value : null
    })
  }))
  // A label whose every value overflowed draws nothing.
  const keep = entries.map((_, at) => series.some((item) => item.values[at] !== null))
  return {
    labels: entries.map(([label]) => label).filter((_, at) => keep[at]),
    series: series.map((item) => ({
      name: item.name,
      values: item.values.filter((_, at) => keep[at])
    })),
    hidden
  }
}

export function buildPoints(grid: string[][], xName: string, yName: string): ChartPoint[] {
  const data = buildSeries(grid, xName, [yName], 'sum', Infinity)
  const values = data.series[0]?.values ?? []
  return data.labels
    .map((label, index) => ({ label, value: values[index] }))
    .filter((point): point is ChartPoint => point.value !== null && point.value !== undefined)
}

export type ScatterPoint = { x: number; y: number; label: string }

/** One point per row with a number in both columns, for each Y column. */
export function buildScatter(
  grid: string[][],
  xName: string,
  yNames: string[],
  limit = 5000
): Array<{ name: string; points: ScatterPoint[] }> {
  const columns = inspectColumns(grid)
  const x = columns.find((column) => column.name === xName)
  if (!x) return []
  return yNames.flatMap((name) => {
    const y = columns.find((column) => column.name === name)
    if (!y) return []
    const points: ScatterPoint[] = []
    for (let r = 1; r < grid.length && points.length < limit; r += 1) {
      const raw = (grid[r][x.index] ?? '').trim()
      const xv = x.kind === 'date' ? Date.parse(raw) : parseNumber(raw)
      const yv = parseNumber(grid[r][y.index] ?? '')
      if (xv === null || Number.isNaN(xv) || yv === null) continue
      points.push({ x: xv, y: yv, label: raw })
    }
    return [{ name: y.name, points }]
  })
}

export type Slice = { label: string; value: number }

/**
 * Pie slices from the first series: positive values only, largest first, with everything past
 * `max - 1` slices joined as "Other".
 */
export function pieSlices(
  labels: string[],
  values: Array<number | null>,
  max = MAX_SLICES
): Slice[] {
  const slices = labels
    .map((label, index) => ({ label, value: values[index] ?? 0 }))
    .filter((slice) => slice.value > 0 && Number.isFinite(slice.value))
    .sort((a, b) => b.value - a.value)
  if (slices.length <= max) return slices
  const rest = slices.slice(max - 1).reduce((total, slice) => total + slice.value, 0)
  return [...slices.slice(0, max - 1), { label: 'Other', value: rest }]
}

/** For each label, the running top of each series when stacked: `[from, to]` per value. */
export function stackSeries(series: ChartSeries[]): Array<Array<[number, number]>> {
  const count = series[0]?.values.length ?? 0
  const up = new Array<number>(count).fill(0)
  const down = new Array<number>(count).fill(0)
  return series.map((item) =>
    item.values.map((value, index) => {
      const v = value ?? 0
      if (v >= 0) {
        const from = up[index]
        up[index] += v
        return [from, up[index]]
      }
      const from = down[index]
      down[index] += v
      return [from, down[index]]
    })
  )
}

export function niceCeil(value: number): number {
  if (!(value > 0) || !Number.isFinite(value)) return 1
  const exp = 10 ** Math.floor(Math.log10(value))
  const n = value / exp
  const nice = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10
  return nice * exp
}

export type ChartScale = { min: number; max: number; step: number; ticks: number[] }

/**
 * A y scale that always includes zero, so negative values hang below the zero line, with about
 * `count` steps of 1, 2, or 5 × 10ⁿ. Values that are not finite are ignored.
 */
export function chartScale(values: number[], count = 4): ChartScale {
  const finite = values.filter((value) => Number.isFinite(value))
  const lo = Math.min(0, ...finite)
  let hi = Math.max(0, ...finite)
  if (lo === hi) hi = 1
  const span = hi - lo
  if (!Number.isFinite(span)) return { min: lo, max: hi, step: hi / 2 - lo / 2, ticks: [lo, 0, hi] }
  const step = niceCeil(span / count)
  // The epsilon keeps 0.2 / 0.05 = 4.000000000000001 from adding a whole extra step.
  const min = Math.floor(lo / step + 1e-9) * step
  const max = Math.ceil(hi / step - 1e-9) * step
  const ticks: number[] = []
  for (let index = 0; index <= Math.round((max - min) / step); index += 1) {
    ticks.push(Number((min + index * step).toPrecision(12)))
  }
  return { min: ticks[0] ?? min, max: ticks[ticks.length - 1] ?? max, step, ticks }
}

/** Like {@link chartScale} but fitted to the values, without reaching for zero (scatter X). */
export function rangeScale(values: number[], count = 5): ChartScale {
  const finite = values.filter((value) => Number.isFinite(value))
  if (finite.length === 0) return chartScale([], count)
  let lo = Math.min(...finite)
  let hi = Math.max(...finite)
  if (lo === hi) {
    lo -= 1
    hi += 1
  }
  const step = niceCeil((hi - lo) / count)
  const min = Math.floor(lo / step + 1e-9) * step
  const max = Math.ceil(hi / step - 1e-9) * step
  const ticks: number[] = []
  for (let index = 0; index <= Math.round((max - min) / step); index += 1) {
    ticks.push(Number((min + index * step).toPrecision(12)))
  }
  return { min: ticks[0] ?? min, max: ticks[ticks.length - 1] ?? max, step, ticks }
}

/** Where `value` sits between `min` (0) and `max` (1), without overflowing on huge ranges. */
export function scaleFraction(scale: ChartScale, value: number): number {
  const span = scale.max / 2 - scale.min / 2
  return span > 0 ? (value / 2 - scale.min / 2) / span : 0
}

const SUFFIXES: Array<[number, string]> = [
  [1e12, 't'],
  [1e9, 'b'],
  [1e6, 'm'],
  [1e3, 'k']
]

/**
 * A short number label. With the tick `step`, enough decimals to tell neighbouring ticks apart
 * (0.001, 0.002); without it, up to four significant digits.
 */
export function formatTick(value: number, step = 0): string {
  if (!Number.isFinite(value)) return '–'
  if (value === 0) return '0'
  const abs = Math.abs(value)
  const [size, suffix] = SUFFIXES.find(([limit]) => abs >= limit) ?? [1, '']
  const scaled = value / size
  if (step > 0 && Number.isFinite(step)) {
    const decimals = Math.min(12, Math.max(0, -Math.floor(Math.log10(step / size) + 1e-9)))
    return `${Number(scaled.toFixed(decimals))}${suffix}`
  }
  return `${Number(scaled.toPrecision(4))}${suffix}`
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const DATE_PARTS = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/
const MAX_LABEL = 12

/**
 * Axis labels short enough to read. Dates drop what every label shares: the year (`Mar 2`), or
 * the day when all fall on one (`14:30`). Other labels are cut with an ellipsis.
 */
export function axisLabels(labels: string[], kind: ChartColumn['kind']): string[] {
  const parts = kind === 'date' ? labels.map((label) => DATE_PARTS.exec(label.trim())) : []
  if (parts.length > 0 && parts.every(Boolean)) {
    const dates = parts as RegExpExecArray[]
    const years = new Set(dates.map((part) => part[1]))
    const days = new Set(dates.map((part) => `${part[1]}-${part[2]}-${part[3]}`))
    const timed = dates.some((part) => part[4] !== undefined && `${part[4]}:${part[5]}` !== '00:00')
    return dates.map((part) => {
      const time = part[4] === undefined ? '' : `${part[4]}:${part[5]}`
      if (timed && days.size === 1 && time) return time
      if (years.size > 1) return `${part[1]}-${part[2]}-${part[3]}`
      const day = `${MONTHS[Number(part[2]) - 1] ?? part[2]} ${Number(part[3])}`
      return timed && time ? `${day} ${time}` : day
    })
  }
  return labels.map((label) =>
    label.length > MAX_LABEL ? `${label.slice(0, MAX_LABEL - 1)}…` : label
  )
}

/** A spec read back from storage or node attributes; anything unknown is dropped. */
export function cleanChartSpec(raw: unknown): ChartSpec | null {
  if (typeof raw !== 'object' || raw === null) return null
  const parsed = raw as Record<string, unknown>
  if (!CHART_KINDS.includes(parsed.kind as ChartKind)) return null
  if (typeof parsed.x !== 'string' || typeof parsed.y !== 'string') return null
  const spec: ChartSpec = { kind: parsed.kind as ChartKind, x: parsed.x, y: parsed.y }
  if (Array.isArray(parsed.series)) {
    const series = parsed.series.filter((name): name is string => typeof name === 'string')
    if (series.length > 0) spec.series = series
  }
  if (CHART_AGGREGATES.includes(parsed.aggregate as ChartAggregate)) {
    spec.aggregate = parsed.aggregate as ChartAggregate
  }
  if (parsed.stacked === true) spec.stacked = true
  if (parsed.horizontal === true) spec.horizontal = true
  return spec
}

/** The extra series as a node attribute: a JSON list, or empty. */
export function seriesAttr(series: string[] | undefined): string {
  return series && series.length > 0 ? JSON.stringify(series) : ''
}

export function parseSeriesAttr(value: unknown): string[] {
  if (typeof value !== 'string' || !value) return []
  try {
    const parsed: unknown = JSON.parse(value)
    return Array.isArray(parsed)
      ? parsed.filter((name): name is string => typeof name === 'string')
      : []
  } catch {
    return []
  }
}

export function loadChartSpec(pageId: string): ChartSpec | null {
  try {
    const raw = window.localStorage.getItem(`paper.chart.${pageId}`)
    return raw ? cleanChartSpec(JSON.parse(raw)) : null
  } catch {
    return null
  }
}

export function saveChartSpec(pageId: string, spec: ChartSpec): void {
  window.localStorage.setItem(`paper.chart.${pageId}`, JSON.stringify(spec))
}
