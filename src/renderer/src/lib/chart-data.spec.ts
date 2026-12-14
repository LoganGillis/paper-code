import { describe, expect, it } from 'vitest'
import { axisLabels, buildPoints, chartScale, formatTick, scaleFraction } from '@/lib/chart-data'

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
