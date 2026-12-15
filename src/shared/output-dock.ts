/** Where a code page's output panel sits next to its editor. */
export type DockSide = 'bottom' | 'left' | 'right'

export const DOCK_SIDES: readonly DockSide[] = ['bottom', 'left', 'right']

export function isDockSide(value: unknown): value is DockSide {
  return typeof value === 'string' && (DOCK_SIDES as readonly string[]).includes(value)
}
