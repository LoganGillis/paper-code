import { describe, expect, it } from 'vitest'
import { IMAGE_MAX_EDGE, dataUrlBytes, edgeSteps, fitWithin } from '@/lib/image-data'

describe('image sizing', () => {
  it('scales down to the longest edge and never up', () => {
    expect(fitWithin(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 })
    expect(fitWithin(1000, 4000, 1600)).toEqual({ width: 400, height: 1600 })
    expect(fitWithin(300, 200, 1600)).toEqual({ width: 300, height: 200 })
    expect(fitWithin(0, 0, 1600)).toEqual({ width: 0, height: 0 })
    expect(fitWithin(10000, 1, 1600)).toEqual({ width: 1600, height: 1 })
  })

  it('tries smaller edges from the cap down', () => {
    const steps = edgeSteps(5000)
    expect(steps[0]).toBe(IMAGE_MAX_EDGE)
    expect(steps.at(-1)).toBeGreaterThanOrEqual(320)
    expect(steps).toEqual([...steps].sort((a, b) => b - a))
    expect(edgeSteps(200)).toEqual([200])
  })

  it('counts decoded bytes of a data URL', () => {
    expect(dataUrlBytes('data:image/png;base64,AAAA')).toBe(3)
    expect(dataUrlBytes('data:image/png;base64,AAA=')).toBe(2)
    expect(dataUrlBytes('data:image/png;base64,AA==')).toBe(1)
  })
})
