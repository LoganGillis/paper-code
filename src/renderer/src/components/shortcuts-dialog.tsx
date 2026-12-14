import { Fragment } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Kbd, KbdGroup } from '@/components/ui/kbd'
import { isMac } from '@/lib/platform'
import { keyLabel, SHORTCUTS, type ShortcutKey } from '@/lib/shortcuts'

export function Keys({ keys }: { keys: ShortcutKey[] }): React.JSX.Element {
  const mac = isMac()
  return (
    <KbdGroup>
      {keys.map((key, index) => (
        <Kbd key={`${key}-${index}`}>{keyLabel(key, mac)}</Kbd>
      ))}
    </KbdGroup>
  )
}

/** Every keyboard shortcut, grouped. Opened from the palette and Settings. */
export function ShortcutsDialog({
  open,
  onOpenChange
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}): React.JSX.Element {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] w-[min(40rem,calc(100vw-2rem))] overflow-auto">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>Keys that work while Paper is in front.</DialogDescription>
        </DialogHeader>
        <div className="tools-shortcuts mt-3">
          {SHORTCUTS.map((group) => (
            <section key={group.title}>
              <h3>{group.title}</h3>
              <dl>
                {group.items.map((item) => (
                  <Fragment key={`${group.title}-${item.label}`}>
                    <dt>{item.label}</dt>
                    <dd>
                      <Keys keys={item.keys} />
                      {item.or ? (
                        <>
                          <span className="text-xs text-muted-foreground">to</span>
                          <Keys keys={item.or} />
                        </>
                      ) : null}
                    </dd>
                  </Fragment>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  )
}
