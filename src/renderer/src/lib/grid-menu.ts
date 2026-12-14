export type MenuAction = {
  /** What the menu's `onAction` receives. */
  id: string
  label: string
  shortcut?: string
  disabled?: boolean
  destructive?: boolean
  icon?: React.ComponentType<{ className?: string }>
}

export type MenuGroup = {
  label: string
  items: MenuEntry[]
  disabled?: boolean
  icon?: React.ComponentType<{ className?: string }>
}

export type MenuEntry = MenuAction | MenuGroup | 'separator'

/** Drops separators at the ends and next to each other, and groups with nothing in them. */
export function tidyMenu(items: MenuEntry[]): MenuEntry[] {
  const out: MenuEntry[] = []
  for (const item of items) {
    if (item === 'separator') {
      if (out.length > 0 && out[out.length - 1] !== 'separator') out.push(item)
      continue
    }
    if ('items' in item) {
      const inner = tidyMenu(item.items)
      if (inner.length > 0) out.push({ ...item, items: inner })
      continue
    }
    out.push(item)
  }
  while (out[out.length - 1] === 'separator') out.pop()
  return out
}
