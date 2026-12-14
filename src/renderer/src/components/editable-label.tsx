import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'

type EditableLabelProps = {
  value: string
  className?: string
  /** When true, double-click does not start a rename (for example on a locked page). */
  disabled?: boolean
  maxLength?: number
  onCommit: (value: string) => void
  /** Controls editing from outside, e.g. F2 in the sidebar; double-click asks to start. */
  editing?: boolean
  onEditingChange?: (editing: boolean) => void
}

export function EditableLabel({
  value,
  className,
  disabled = false,
  maxLength,
  onCommit,
  editing: controlled,
  onEditingChange
}: EditableLabelProps): React.JSX.Element {
  const [own, setOwn] = useState(false)
  const editing = controlled ?? own
  const setEditing = (next: boolean): void => {
    if (controlled === undefined) setOwn(next)
    onEditingChange?.(next)
  }
  const [draft, setDraft] = useState(value)
  const cancelled = useRef(false)

  useEffect(() => {
    if (!editing) setDraft(value)
  }, [editing, value])

  if (!editing || disabled) {
    return (
      <span
        className={cn('min-w-0 truncate', className)}
        onDoubleClick={(event) => {
          if (disabled) return
          event.stopPropagation()
          setEditing(true)
        }}
      >
        {value}
      </span>
    )
  }

  return (
    <input
      autoFocus
      onFocus={(event) => {
        cancelled.current = false
        event.currentTarget.select()
      }}
      maxLength={maxLength}
      value={draft}
      className={cn(
        'min-w-0 flex-1 bg-transparent p-0 text-inherit outline-none placeholder:text-muted-foreground/70',
        className
      )}
      onClick={(event) => event.stopPropagation()}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => {
        if (cancelled.current) {
          cancelled.current = false
          return
        }
        const next = draft.trim()
        setEditing(false)
        if (next && next !== value) onCommit(next)
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.currentTarget.blur()
        }
        if (event.key === 'Escape') {
          // Cancels without the blur that follows committing the draft.
          event.preventDefault()
          setDraft(value)
          cancelled.current = true
          setEditing(false)
        }
      }}
    />
  )
}
