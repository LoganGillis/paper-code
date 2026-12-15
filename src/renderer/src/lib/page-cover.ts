/** Covers a Markdown page can have: colours and gradients from the app palette, no images. */
export const COVERS = [
  {
    id: 'rose',
    label: 'Rose',
    css: 'linear-gradient(135deg, oklch(0.86 0.06 12), oklch(0.8 0.08 30))'
  },
  {
    id: 'amber',
    label: 'Amber',
    css: 'linear-gradient(135deg, oklch(0.9 0.07 85), oklch(0.83 0.09 65))'
  },
  {
    id: 'sage',
    label: 'Sage',
    css: 'linear-gradient(135deg, oklch(0.88 0.05 140), oklch(0.8 0.06 165))'
  },
  {
    id: 'sky',
    label: 'Sky',
    css: 'linear-gradient(135deg, oklch(0.88 0.05 230), oklch(0.8 0.07 250))'
  },
  {
    id: 'lilac',
    label: 'Lilac',
    css: 'linear-gradient(135deg, oklch(0.87 0.05 310), oklch(0.8 0.07 290))'
  },
  {
    id: 'slate',
    label: 'Slate',
    css: 'linear-gradient(135deg, oklch(0.85 0.015 250), oklch(0.76 0.025 250))'
  },
  {
    id: 'dawn',
    label: 'Dawn',
    css: 'linear-gradient(120deg, oklch(0.88 0.06 20), oklch(0.9 0.07 75) 55%, oklch(0.9 0.05 110))'
  },
  {
    id: 'meadow',
    label: 'Meadow',
    css: 'linear-gradient(120deg, oklch(0.9 0.06 120), oklch(0.86 0.05 170) 50%, oklch(0.85 0.06 220))'
  },
  {
    id: 'dusk',
    label: 'Dusk',
    css: 'linear-gradient(120deg, oklch(0.78 0.07 280), oklch(0.82 0.07 320) 50%, oklch(0.87 0.06 20))'
  },
  {
    id: 'paper',
    label: 'Paper',
    css: 'linear-gradient(180deg, oklch(0.95 0.012 85), oklch(0.9 0.02 80))'
  }
] as const

export type CoverId = (typeof COVERS)[number]['id']

/** The cover when `value` names one, else null. */
export function coverFor(value: unknown): (typeof COVERS)[number] | null {
  return COVERS.find((cover) => cover.id === value) ?? null
}

/** The cover stored on a doc's JSON, or null. */
export function docCover(
  doc: { attrs?: Record<string, unknown> } | null | undefined
): string | null {
  const cover = doc?.attrs?.cover
  return typeof cover === 'string' ? cover : null
}
