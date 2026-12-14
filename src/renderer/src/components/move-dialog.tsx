import { useEffect, useMemo, useRef, useState } from 'react'
import { IconBadge } from '@/components/icon-picker'
import { EmptyState } from '@/components/empty-state'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  filterMoveTargets,
  firstMoveTarget,
  moveTargets,
  type MoveTarget
} from '@/lib/move-targets'
import { showUndo } from '@/lib/notify'
import type { ToolDialog } from '@/lib/tool-dialogs'
import { cn } from '@/lib/utils'
import { useWorkspace } from '@/lib/workspace'

type MoveRequest = Extract<ToolDialog, { kind: 'move' }>

function step(targets: MoveTarget[], from: number, by: 1 | -1): number {
  for (let index = from + by; index >= 0 && index < targets.length; index += by) {
    if (!targets[index].disabled) return index
  }
  return from
}

/** Picks where a page or folder goes, by search or arrow keys, within its own space. */
export function MoveDialog({
  request,
  onClose
}: {
  request: MoveRequest
  onClose: () => void
}): React.JSX.Element {
  const { trees, tools } = useWorkspace()
  const [query, setQuery] = useState('')
  const tree = trees[request.spaceId]
  const all = useMemo(
    () => (tree ? moveTargets(tree, request.subject) : []),
    [request.subject, tree]
  )
  const shown = useMemo(() => filterMoveTargets(all, query), [all, query])
  const [index, setIndex] = useState(() => firstMoveTarget(shown))
  const list = useRef<HTMLDivElement>(null)

  useEffect(() => setIndex(firstMoveTarget(shown)), [shown])
  useEffect(() => {
    list.current?.querySelector(`[data-index="${index}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [index])

  const pick = async (target: MoveTarget | undefined): Promise<void> => {
    if (!target || target.disabled) return
    onClose()
    const { subject } = request
    const moved =
      subject.kind === 'page'
        ? await tools.movePageTo(subject.id, target.folderId)
        : await tools.moveFolderTo(subject.id, target.folderId)
    if (!moved) return
    showUndo(`Moved to ${target.name}`, async () => {
      if (subject.kind === 'page') await tools.movePageTo(subject.id, moved.from)
      else await tools.moveFolderTo(subject.id, moved.from)
    })
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="w-[min(28rem,calc(100vw-2rem))] gap-0 overflow-hidden p-0">
        <DialogHeader className="px-5 pt-5 pb-3">
          <DialogTitle>Move {request.title}</DialogTitle>
          <DialogDescription>
            Pick a folder in {tree?.space.name ?? 'this space'}.
          </DialogDescription>
        </DialogHeader>
        <div className="px-5 pb-3">
          <Input
            autoFocus
            value={query}
            placeholder="Search folders…"
            aria-label="Search folders"
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault()
                setIndex((current) => step(shown, current, event.key === 'ArrowDown' ? 1 : -1))
              } else if (event.key === 'Enter') {
                event.preventDefault()
                void pick(shown[index])
              }
            }}
          />
        </div>
        <div
          ref={list}
          role="listbox"
          aria-label="Folders"
          className="max-h-72 overflow-auto border-t border-border/60 py-1.5"
        >
          {shown.length === 0 ? (
            <EmptyState className="py-6">No matching folders.</EmptyState>
          ) : (
            shown.map((target, itemIndex) => (
              <button
                key={target.folderId ?? 'root'}
                type="button"
                role="option"
                data-index={itemIndex}
                aria-selected={itemIndex === index}
                aria-disabled={Boolean(target.disabled)}
                className={cn(
                  'flex w-full items-center gap-2 py-1.5 pr-5 text-left text-[13px]',
                  target.disabled
                    ? 'cursor-default text-muted-foreground'
                    : itemIndex === index
                      ? 'bg-accent'
                      : 'hover:bg-accent/70'
                )}
                style={{ paddingLeft: 20 + target.depth * 14 }}
                onMouseMove={() => !target.disabled && setIndex(itemIndex)}
                onClick={() => void pick(target)}
              >
                <IconBadge
                  icon={target.icon}
                  color={target.iconColor}
                  variant={target.folderId ? 'plain' : undefined}
                  className="size-5"
                />
                <span className="min-w-0 flex-1 truncate">
                  {target.name}
                  {query && target.parents.length ? (
                    <span className="ml-2 text-xs text-muted-foreground">
                      {target.parents.join(' / ')}
                    </span>
                  ) : null}
                </span>
                {target.disabled ? (
                  <span className="shrink-0 text-xs text-muted-foreground">{target.disabled}</span>
                ) : null}
              </button>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
