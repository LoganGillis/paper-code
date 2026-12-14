import { useState } from 'react'
import { ImagePlus } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { COVERS, coverFor } from '@/lib/page-cover'
import { cn } from '@/lib/utils'

function CoverSwatches({
  current,
  onPick
}: {
  current: string | null
  onPick: (cover: string | null) => void
}): React.JSX.Element {
  return (
    <div>
      <p className="px-1 pb-2 text-[11px] font-medium text-muted-foreground">Cover</p>
      <div className="grid grid-cols-5 gap-1.5">
        {COVERS.map((cover) => (
          <button
            key={cover.id}
            type="button"
            title={cover.label}
            aria-label={cover.label}
            aria-pressed={cover.id === current}
            className={cn(
              'h-9 rounded-md ring-offset-2 ring-offset-popover outline-none focus-visible:ring-2 focus-visible:ring-ring',
              cover.id === current && 'ring-2 ring-foreground/40'
            )}
            style={{ background: cover.css }}
            onClick={() => onPick(cover.id)}
          />
        ))}
      </div>
      {current ? (
        <button
          type="button"
          className="mt-2 w-full rounded-md px-2 py-1 text-left text-[12.5px] text-muted-foreground hover:bg-accent hover:text-foreground"
          onClick={() => onPick(null)}
        >
          Remove cover
        </button>
      ) : null}
    </div>
  )
}

/** A popover of palette covers behind `children`. */
export function CoverPicker({
  current,
  onPick,
  children
}: {
  current: string | null
  onPick: (cover: string | null) => void
  children: React.ReactNode
}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-3">
        <CoverSwatches
          current={current}
          onPick={(cover) => {
            setOpen(false)
            onPick(cover)
          }}
        />
      </PopoverContent>
    </Popover>
  )
}

/** The cover band across the top of a Markdown page. */
export function PageCover({
  cover,
  editable,
  onChange
}: {
  cover: string
  editable: boolean
  onChange: (cover: string | null) => void
}): React.JSX.Element | null {
  const found = coverFor(cover)
  if (!found) return null
  return (
    <div
      className="paper-cover group/cover relative h-44 w-full shrink-0"
      style={{ background: found.css }}
    >
      {editable ? (
        <div className="absolute right-4 bottom-3 flex gap-1 opacity-0 transition-opacity group-hover/cover:opacity-100 focus-within:opacity-100">
          <CoverPicker current={cover} onPick={onChange}>
            <button type="button" className="paper-cover-button">
              <ImagePlus className="size-3.5" />
              Change cover
            </button>
          </CoverPicker>
          <button type="button" className="paper-cover-button" onClick={() => onChange(null)}>
            Remove
          </button>
        </div>
      ) : null}
    </div>
  )
}
