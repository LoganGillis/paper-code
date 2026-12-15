import { describe, expect, it } from 'vitest'
import {
  calloutKind,
  imageAlign,
  imageWidth,
  isImageSrc,
  isoDate,
  toggleLevel
} from './markdown-attrs'

describe('rich block attributes', () => {
  it('accepts only embedded raster images', () => {
    expect(isImageSrc('data:image/png;base64,iVBORw0KGgo=')).toBe(true)
    expect(isImageSrc('data:image/webp;base64,UklGR')).toBe(true)
    expect(isImageSrc('https://example.com/a.png')).toBe(false)
    expect(isImageSrc('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false)
    expect(isImageSrc('data:image/png;base64,AA" onerror="x')).toBe(false)
    expect(isImageSrc('blob:file:///x')).toBe(false)
  })

  it('falls back to safe defaults', () => {
    expect(calloutKind('tip')).toBe('tip')
    expect(calloutKind('red; background: url(x)')).toBe('note')
    expect(imageAlign('right')).toBe('right')
    expect(imageAlign('justify')).toBe('center')
    expect(toggleLevel('2')).toBe(2)
    expect(toggleLevel(4)).toBeNull()
  })

  it('clamps image widths', () => {
    expect(imageWidth('320')).toBe(320)
    expect(imageWidth(10)).toBe(48)
    expect(imageWidth(1e9)).toBe(2000)
    expect(imageWidth('wide')).toBeNull()
    expect(imageWidth(-5)).toBeNull()
  })

  it('checks calendar dates', () => {
    expect(isoDate('2024-02-29')).toBe('2024-02-29')
    expect(isoDate('2023-02-29')).toBeNull()
    expect(isoDate('2026-13-01')).toBeNull()
    expect(isoDate('14/12/2026')).toBeNull()
  })
})
