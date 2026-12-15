import { useState } from 'react'
import { NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react'
import type { ReactNodeViewProps } from '@tiptap/react'
import { CalendarDays } from 'lucide-react'
import { isoDate } from '@shared/markdown-attrs'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { dateLabel, todayIso } from '@/lib/inline-date'
import { InlineDate } from '@/lib/md-schema'
import { useEditable } from '@/lib/use-editable'

export const PaperInlineDate = InlineDate.extend({
  addNodeView() {
    return ReactNodeViewRenderer(DateView)
  }
})

function DateView({ node, updateAttributes, editor }: ReactNodeViewProps): React.JSX.Element {
  const canEdit = useEditable(editor)
  const [open, setOpen] = useState(false)
  const iso = isoDate(node.attrs.date) ?? ''
  const chip = (
    <span className="paper-date inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[13px] align-middle">
      <CalendarDays className="size-3.5 opacity-70" />
      <time dateTime={iso}>{dateLabel(iso)}</time>
    </span>
  )
  return (
    <NodeViewWrapper as="span" className="inline-block align-middle" contentEditable={false}>
      {canEdit ? (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <button type="button" aria-label={`Date, ${dateLabel(iso)}`}>
              {chip}
            </button>
          </PopoverTrigger>
          <PopoverContent className="w-56 p-2">
            <Input
              type="date"
              value={iso}
              onChange={(event) => {
                const next = isoDate(event.target.value)
                if (next) updateAttributes({ date: next })
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  setOpen(false)
                  editor.commands.focus()
                }
              }}
            />
            <button
              type="button"
              className="mt-1.5 w-full rounded-md px-2 py-1 text-left text-[13px] hover:bg-accent"
              onClick={() => {
                updateAttributes({ date: todayIso() })
                setOpen(false)
              }}
            >
              Today
            </button>
          </PopoverContent>
        </Popover>
      ) : (
        chip
      )}
    </NodeViewWrapper>
  )
}
