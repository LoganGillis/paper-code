import { Fragment } from 'react'
import { LockHint } from '@/components/lock-hint'
import {
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger
} from '@/components/ui/context-menu'
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger
} from '@/components/ui/dropdown-menu'
import {
  menuEntries,
  pageTools,
  SUBMENU_ICON,
  type ToolAction,
  type ToolOptions,
  type ToolPage
} from '@/lib/page-tools'
import { TOOL_ICONS } from '@/lib/tool-icons'
import { usePageTools } from '@/lib/use-page-tools'
import { cn } from '@/lib/utils'

const PARTS = {
  dropdown: {
    Item: DropdownMenuItem,
    Separator: DropdownMenuSeparator,
    Sub: DropdownMenuSub,
    SubTrigger: DropdownMenuSubTrigger,
    SubContent: DropdownMenuSubContent
  },
  context: {
    Item: ContextMenuItem,
    Separator: ContextMenuSeparator,
    Sub: ContextMenuSub,
    SubTrigger: ContextMenuSubTrigger,
    SubContent: ContextMenuSubContent
  }
} as const

/**
 * A page's tools as menu items, for a dropdown or a context menu. `separated` puts a separator
 * before them, for menus that already have items above.
 */
export function PageToolItems({
  menu,
  page,
  options,
  separated
}: {
  menu: 'dropdown' | 'context'
  page: ToolPage
  options: ToolOptions
  separated?: boolean
}): React.JSX.Element | null {
  const run = usePageTools()
  const entries = menuEntries(pageTools(page, options))
  if (entries.length === 0) return null
  const { Item, Separator, Sub, SubTrigger, SubContent } = PARTS[menu]

  const item = (action: ToolAction, inSub: boolean): React.JSX.Element => {
    const Icon = TOOL_ICONS[action.icon]
    return (
      <Item
        key={action.key}
        disabled={Boolean(action.disabled)}
        className={cn(action.destructive && 'text-destructive focus:text-destructive')}
        onSelect={() => void run(page, action.action)}
      >
        {inSub ? null : <Icon className="size-3.5" />}
        {action.label}
        {action.disabled ? <LockHint>{action.disabled}</LockHint> : null}
      </Item>
    )
  }

  return (
    <>
      {separated ? <Separator /> : null}
      {entries.map((entry, index) => {
        if (entry.kind === 'separator') return <Separator key={`separator-${index}`} />
        if (entry.kind === 'item') return item(entry.item, false)
        const Icon = TOOL_ICONS[SUBMENU_ICON[entry.label]]
        return (
          <Fragment key={entry.label}>
            <Sub>
              <SubTrigger>
                <Icon className="size-3.5" />
                {entry.label}
              </SubTrigger>
              <SubContent className="min-w-40">
                {entry.items.map((action, at) => (
                  <Fragment key={action.key}>
                    {action.sectionStart && at > 0 ? <Separator /> : null}
                    {item(action, true)}
                  </Fragment>
                ))}
              </SubContent>
            </Sub>
          </Fragment>
        )
      })}
    </>
  )
}
