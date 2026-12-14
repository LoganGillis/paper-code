import { useEffect, useLayoutEffect, useRef } from 'react'
import type { SlashItem } from '@/lib/slash-items'
import { cn } from '@/lib/utils'

export function SlashMenu({
  items,
  index,
  filtering,
  top,
  above,
  left,
  onPick,
  onHover
}: {
  items: SlashItem[]
  index: number
  filtering: boolean
  top: number
  above: number
  left: number
  onPick: (item: SlashItem) => void
  onHover: (index: number) => void
}): React.JSX.Element {
  const list = useRef<HTMLDivElement>(null)

  // Opens above the caret when there is no room below it in the window.
  useLayoutEffect(() => {
    const el = list.current
    if (!el) return
    el.style.top = `${top}px`
    const box = el.getBoundingClientRect()
    const flipped = box.top - (top - above) - box.height
    if (box.bottom > window.innerHeight - 8 && flipped >= 8) {
      el.style.top = `${above - box.height}px`
    }
  }, [top, above, items.length])

  useEffect(() => {
    const active = list.current?.querySelector<HTMLElement>(`[data-index="${index}"]`)
    active?.scrollIntoView({ block: 'nearest' })
  }, [index])

  return (
    <div
      ref={list}
      role="listbox"
      aria-label="Insert block"
      className="paper-float absolute z-30 max-h-80 w-72 overflow-y-auto overscroll-contain rounded-xl p-1"
      style={{ left }}
      onWheel={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.preventDefault()}
    >
      {items.map((item, k) => {
        const prev = items[k - 1]
        const Icon = item.icon
        return (
          <div key={item.title}>
            {!filtering && item.group !== prev?.group ? (
              <p className="px-2 pt-2 pb-1 text-[10px] font-medium tracking-[0.14em] text-muted-foreground uppercase">
                {item.group}
              </p>
            ) : null}
            <button
              type="button"
              role="option"
              aria-selected={k === index}
              data-index={k}
              className={cn(
                'flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left',
                k === index ? 'bg-accent' : 'hover:bg-accent/60'
              )}
              onMouseMove={() => {
                if (k !== index) onHover(k)
              }}
              onMouseDown={(event) => {
                event.preventDefault()
                onPick(item)
              }}
            >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-md border border-border/70 bg-background/60 text-muted-foreground">
                <Icon className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm">{item.title}</span>
                <span className="block truncate text-[11.5px] text-muted-foreground">
                  {item.hint}
                </span>
              </span>
            </button>
          </div>
        )
      })}
    </div>
  )
}
