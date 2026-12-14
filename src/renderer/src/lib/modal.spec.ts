import { describe, expect, it } from 'vitest'
import { modalOpen } from './modal'

const root = (elements: Array<{ inPopper: boolean }>): Pick<Document, 'querySelectorAll'> =>
  ({
    querySelectorAll: () =>
      elements.map(({ inPopper }) => ({ closest: () => (inPopper ? {} : null) }))
  }) as unknown as Pick<Document, 'querySelectorAll'>

describe('modalOpen', () => {
  it('sees an open dialog', () => {
    expect(modalOpen(root([{ inPopper: false }]))).toBe(true)
  })

  it('ignores popovers and closed dialogs', () => {
    expect(modalOpen(root([{ inPopper: true }]))).toBe(false)
    expect(modalOpen(root([]))).toBe(false)
  })
})
