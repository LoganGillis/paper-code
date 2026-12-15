import {
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger
} from '@/components/ui/context-menu'
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger
} from '@/components/ui/dropdown-menu'
import { tidyMenu, type MenuEntry } from '@/lib/grid-menu'
import { cn } from '@/lib/utils'

const PARTS = {
  context: {
    Item: ContextMenuItem,
    Separator: ContextMenuSeparator,
    Shortcut: ContextMenuShortcut,
    Sub: ContextMenuSub,
    SubTrigger: ContextMenuSubTrigger,
    SubContent: ContextMenuSubContent
  },
  dropdown: {
    Item: DropdownMenuItem,
    Separator: DropdownMenuSeparator,
    Shortcut: DropdownMenuShortcut,
    Sub: DropdownMenuSub,
    SubTrigger: DropdownMenuSubTrigger,
    SubContent: DropdownMenuSubContent
  }
} as const

/** Draws a menu described by {@link MenuEntry} items as a context menu or a dropdown. */
export function GridMenuItems({
  items,
  kind,
  onAction
}: {
  items: MenuEntry[]
  kind: 'context' | 'dropdown'
  onAction: (id: string) => void
}): React.JSX.Element {
  const P = PARTS[kind]
  return (
    <>
      {tidyMenu(items).map((item, index) => {
        if (item === 'separator') return <P.Separator key={`sep-${index}`} />
        if ('items' in item) {
          return (
            <P.Sub key={item.label}>
              <P.SubTrigger disabled={item.disabled}>
                {item.icon ? <item.icon className="size-4 text-muted-foreground" /> : null}
                {item.label}
              </P.SubTrigger>
              <P.SubContent className="min-w-40">
                <GridMenuItems items={item.items} kind={kind} onAction={onAction} />
              </P.SubContent>
            </P.Sub>
          )
        }
        return (
          <P.Item
            key={item.id}
            disabled={item.disabled}
            className={cn(item.destructive && 'text-destructive focus:text-destructive')}
            onSelect={() => onAction(item.id)}
          >
            {item.icon ? <item.icon className="size-4 text-muted-foreground" /> : null}
            {item.label}
            {item.shortcut ? <P.Shortcut>{item.shortcut}</P.Shortcut> : null}
          </P.Item>
        )
      })}
    </>
  )
}
