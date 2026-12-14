import { cn } from '@/lib/utils'

/** The quiet line under a data page: what is selected on the left, the table or file on the right. */
export function StatusLine({
  children,
  className
}: {
  children: React.ReactNode
  className?: string
}): React.JSX.Element {
  return (
    <div
      className={cn(
        'flex h-7 shrink-0 items-center gap-3 border-t border-border/60 px-3 font-mono text-[11px] text-muted-foreground',
        className
      )}
    >
      {children}
    </div>
  )
}
