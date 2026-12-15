import { describe, expect, it } from 'vitest'
import {
  deflateImages,
  IMAGE_REF_PREFIX,
  imageHash,
  imageRefs,
  inflateImages,
  SHARED_IMAGE_MIN
} from './version-store'

const big = `data:image/png;base64,${'A'.repeat(SHARED_IMAGE_MIN)}`
const small = 'data:image/png;base64,iVBORw0KGgo='

describe('deflateImages', () => {
  it('swaps large image data URLs for references and puts them back exactly', () => {
    const content = JSON.stringify({ a: big, b: [big, small], c: 'text' })
    const out = deflateImages(content)
    expect(out.images.size).toBe(1)
    expect(out.content).not.toContain(big)
    expect(out.content).toContain(small)
    expect(out.content).toContain(`${IMAGE_REF_PREFIX}${imageHash(big)}`)
    expect(imageRefs(out.content)).toEqual([imageHash(big)])
    expect(inflateImages(out.content, out.images)).toBe(content)
  })

  it('leaves content without images, and unknown references, alone', () => {
    expect(deflateImages('plain').content).toBe('plain')
    const ref = `${IMAGE_REF_PREFIX}${'f'.repeat(64)}`
    expect(inflateImages(ref, new Map([['0'.repeat(64), big]]))).toBe(ref)
  })

  it('is stable, so unchanged images compare equal across saves', () => {
    expect(deflateImages(big).content).toBe(deflateImages(big).content)
  })
})
