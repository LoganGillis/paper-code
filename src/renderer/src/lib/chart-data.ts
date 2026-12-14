export type ChartKind = 'bar' | 'line' | 'area'

export type ChartSpec = {
  kind: ChartKind
  x: string
  y: string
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

export const CHART_KINDS: ChartKind[] = ['bar', 'line', 'area']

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

export function buildPoints(grid: string[][], xName: string, yName: string): ChartPoint[] {
  const columns = inspectColumns(grid)
  const x = columns.find((column) => column.name === xName)
  const y = columns.find((column) => column.name === yName)
  if (!x || !y || grid.length < 2) return []

  const grouped = new Map<string, { value: number; sort: number }>()
  for (const row of grid.slice(1)) {
    const label = (row[x.index] ?? '').trim()
    if (!label) continue
    const value = parseNumber(row[y.index] ?? '')
    if (value === null) continue
    const sort =
      x.kind === 'date'
        ? Date.parse(label) || 0
        : x.kind === 'number'
          ? (parseNumber(label) ?? 0)
          : grouped.size
    const prev = grouped.get(label)
    grouped.set(label, { value: (prev?.value ?? 0) + value, sort: prev?.sort ?? sort })
  }

  const points = [...grouped.entries()]
    .filter(([, item]) => Number.isFinite(item.value))
    .map(([label, item]) => ({ label, value: item.value, sort: item.sort }))
  if (x.kind === 'date' || x.kind === 'number') {
    points.sort((a, b) => a.sort - b.sort)
  }
  return points.map(({ label, value }) => ({ label, value }))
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

export function loadChartSpec(pageId: string): ChartSpec | null {
  try {
    const raw = window.localStorage.getItem(`paper.chart.${pageId}`)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<ChartSpec>
    if (parsed.kind !== 'bar' && parsed.kind !== 'line' && parsed.kind !== 'area') return null
    if (typeof parsed.x !== 'string' || typeof parsed.y !== 'string') return null
    return { kind: parsed.kind, x: parsed.x, y: parsed.y }
  } catch {
    return null
  }
}

export function saveChartSpec(pageId: string, spec: ChartSpec): void {
  window.localStorage.setItem(`paper.chart.${pageId}`, JSON.stringify(spec))
}
