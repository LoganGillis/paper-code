import { describe, expect, it } from 'vitest'
import {
  axisLabels,
  buildPoints,
  buildScatter,
  buildSeries,
  chartScale,
  cleanChartSpec,
  formatTick,
  parseSeriesAttr,
  pieSlices,
  rangeScale,
  scaleFraction,
  seriesAttr,
  seriesNames,
  stackSeries
} from '@/lib/chart-data'

describe('chartScale', () => {
  it('reaches below zero for negative values', () => {
    const scale = chartScale([100, -50, -400])
    expect(scale.min).toBeLessThanOrEqual(-400)
    expect(scale.max).toBeGreaterThanOrEqual(100)
    expect(scale.ticks).toContain(0)
    expect(scaleFraction(scale, -400)).toBeGreaterThanOrEqual(0)
    expect(scaleFraction(scale, 0)).toBeGreaterThan(0)
  })

  it('draws an all-negative series from zero down', () => {
    const scale = chartScale([-100, -50])
    expect(scale.max).toBe(0)
    expect(scale.min).toBe(-100)
    expect(scaleFraction(scale, 0)).toBe(1)
    expect(scaleFraction(scale, -100)).toBe(0)
  })

  it('keeps zero-only and empty data drawable', () => {
    expect(chartScale([0, 0])).toMatchObject({ min: 0, max: 1 })
    expect(chartScale([])).toMatchObject({ min: 0, max: 1 })
  })

  it('ignores values that are not finite', () => {
    const scale = chartScale([5, Infinity, NaN, -Infinity])
    expect(scale.min).toBe(0)
    expect(scale.max).toBe(6)
    expect(scale.ticks.every(Number.isFinite)).toBe(true)
  })

  it('does not overflow on huge ranges', () => {
    const scale = chartScale([1.7e308, -1.7e308])
    expect(Number.isFinite(scaleFraction(scale, 1e308))).toBe(true)
    expect(Number.isFinite(scaleFraction(scale, -1e308))).toBe(true)
  })

  it('does not add a step for float noise', () => {
    expect(chartScale([0.1, 0.2]).max).toBeCloseTo(0.2)
  })
})

describe('formatTick', () => {
  it('tells small ticks apart', () => {
    const scale = chartScale([0.004])
    const labels = scale.ticks.map((tick) => formatTick(tick, scale.step))
    expect(new Set(labels).size).toBe(labels.length)
    expect(labels).toContain('0.002')
  })

  it('shortens big numbers', () => {
    expect(formatTick(2500, 500)).toBe('2.5k')
    expect(formatTick(3_000_000, 1_000_000)).toBe('3m')
    expect(formatTick(-1500, 500)).toBe('-1.5k')
  })

  it('shows up to four significant digits without a step', () => {
    expect(formatTick(0.00123)).toBe('0.00123')
    expect(formatTick(15)).toBe('15')
    expect(formatTick(Infinity)).toBe('–')
  })
})

describe('buildPoints', () => {
  it('drops groups whose sum overflows', () => {
    const grid = [
      ['k', 'v'],
      ['a', '1e308'],
      ['a', '1e308'],
      ['b', '2']
    ]
    expect(buildPoints(grid, 'k', 'v')).toEqual([{ label: 'b', value: 2 }])
  })
})

describe('axisLabels', () => {
  it('drops a shared year from dates', () => {
    expect(axisLabels(['2026-03-02', '2026-03-10'], 'date')).toEqual(['Mar 2', 'Mar 10'])
  })

  it('keeps the year when dates span years', () => {
    expect(axisLabels(['2025-12-31', '2026-01-01'], 'date')).toEqual(['2025-12-31', '2026-01-01'])
  })

  it('shows times for one day and day plus time across days', () => {
    expect(axisLabels(['2026-03-02T09:00:00', '2026-03-02T14:30:00'], 'date')).toEqual([
      '09:00',
      '14:30'
    ])
    expect(axisLabels(['2026-03-02T09:00', '2026-03-03T14:30'], 'date')).toEqual([
      'Mar 2 09:00',
      'Mar 3 14:30'
    ])
  })

  it('cuts long text with an ellipsis', () => {
    expect(axisLabels(['A very long category name'], 'text')[0]).toBe('A very long…')
    expect(axisLabels(['Short'], 'text')).toEqual(['Short'])
  })
})

describe('buildSeries', () => {
  const grid = [
    ['region', 'qty', 'price', 'note'],
    ['East', '3', '10', 'x'],
    ['West', '2', '', 'y'],
    ['East', '1', '30', ''],
    ['', '9', '9', ''],
    ['North', 'n/a', '5', '']
  ]

  it('combines rows per label for each series', () => {
    const data = buildSeries(grid, 'region', ['qty', 'price'])
    expect(data.labels).toEqual(['East', 'West', 'North'])
    expect(data.series).toEqual([
      { name: 'qty', values: [4, 2, null] },
      { name: 'price', values: [40, null, 5] }
    ])
  })

  it('averages, counts, and takes extremes', () => {
    expect(buildSeries(grid, 'region', ['qty'], 'avg').series[0].values).toEqual([2, 2])
    expect(buildSeries(grid, 'region', ['qty'], 'count').series[0].values).toEqual([2, 1])
    expect(buildSeries(grid, 'region', ['price'], 'min').series[0].values).toEqual([10, 5])
    expect(buildSeries(grid, 'region', ['price'], 'max').series[0].values).toEqual([30, 5])
  })

  it('orders dates and caps categories', () => {
    const dated = [
      ['d', 'v'],
      ['2026-03-02', '1'],
      ['2026-01-01', '2'],
      ['2026-02-01', '3']
    ]
    expect(buildSeries(dated, 'd', ['v']).labels).toEqual([
      '2026-01-01',
      '2026-02-01',
      '2026-03-02'
    ])
    const capped = buildSeries(dated, 'd', ['v'], 'sum', 2)
    expect(capped.labels).toHaveLength(2)
    expect(capped.hidden).toBe(1)
  })

  it('names each series once', () => {
    expect(seriesNames({ y: 'a', series: ['b', 'a', ''] })).toEqual(['a', 'b'])
  })
})

describe('chart shapes', () => {
  it('stacks positives up and negatives down', () => {
    const stacked = stackSeries([
      { name: 'a', values: [1, -2] },
      { name: 'b', values: [2, -1] }
    ])
    expect(stacked).toEqual([
      [
        [0, 1],
        [0, -2]
      ],
      [
        [1, 3],
        [-2, -3]
      ]
    ])
  })

  it('keeps the biggest slices and joins the rest', () => {
    const slices = pieSlices(['a', 'b', 'c', 'd', 'e'], [5, 4, 0, 2, 1], 3)
    expect(slices).toEqual([
      { label: 'a', value: 5 },
      { label: 'b', value: 4 },
      { label: 'Other', value: 3 }
    ])
  })

  it('plots rows with numbers in both columns', () => {
    const grid = [
      ['x', 'y'],
      ['1', '2'],
      ['a', '3'],
      ['4', '']
    ]
    expect(buildScatter(grid, 'x', ['y'])).toEqual([
      { name: 'y', points: [{ x: 1, y: 2, label: '1' }] }
    ])
  })
})

describe('chart specs', () => {
  it('reads back known options only', () => {
    expect(
      cleanChartSpec({ kind: 'pie', x: 'a', y: 'b', aggregate: 'avg', stacked: true })
    ).toEqual({
      kind: 'pie',
      x: 'a',
      y: 'b',
      aggregate: 'avg',
      stacked: true
    })
    expect(cleanChartSpec({ kind: 'radar', x: 'a', y: 'b' })).toBeNull()
    expect(cleanChartSpec({ kind: 'bar', x: 'a', y: 'b', aggregate: 'median' })).toEqual({
      kind: 'bar',
      x: 'a',
      y: 'b'
    })
  })

  it('round-trips the series attribute', () => {
    expect(parseSeriesAttr(seriesAttr(['a, b', 'c']))).toEqual(['a, b', 'c'])
    expect(seriesAttr([])).toBe('')
    expect(parseSeriesAttr('not json')).toEqual([])
  })
})

describe('rangeScale', () => {
  it('fits the values without reaching for zero', () => {
    const scale = rangeScale([102, 148])
    expect(scale.min).toBe(100)
    expect(scale.max).toBe(150)
    expect(rangeScale([5, 5]).ticks.length).toBeGreaterThan(1)
  })
})
