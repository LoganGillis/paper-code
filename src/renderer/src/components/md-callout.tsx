import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react'
import type { ReactNodeViewProps } from '@tiptap/react'
import { CircleAlert, Info, Lightbulb, OctagonAlert, type LucideIcon } from 'lucide-react'
import { calloutKind, type CalloutKind } from '@shared/markdown-attrs'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Callout } from '@/lib/md-schema'
import { useEditable } from '@/lib/use-editable'

const CALLOUT_STYLES: Record<CalloutKind, { label: string; icon: LucideIcon }> = {
  note: { label: 'Note', icon: Info },
  tip: { label: 'Tip', icon: Lightbulb },
  warning: { label: 'Warning', icon: CircleAlert },
  danger: { label: 'Danger', icon: OctagonAlert }
}

export const PaperCallout = Callout.extend({
  addNodeView() {
    return ReactNodeViewRenderer(CalloutView)
  }
})

function CalloutView({ node, updateAttributes, editor }: ReactNodeViewProps): React.JSX.Element {
  const canEdit = useEditable(editor)
  const kind = calloutKind(node.attrs.kind)
  const { icon: Icon, label } = CALLOUT_STYLES[kind]
  return (
    <NodeViewWrapper className="paper-callout" data-kind={kind}>
      <span className="paper-callout-icon" contentEditable={false}>
        {canEdit ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" aria-label={`${label} callout, change kind`} title={label}>
                <Icon className="size-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="min-w-36">
              {(Object.keys(CALLOUT_STYLES) as CalloutKind[]).map((key) => {
                const Item = CALLOUT_STYLES[key].icon
                return (
                  <DropdownMenuItem
                    key={key}
                    onSelect={() => updateAttributes({ kind: key })}
                    className="paper-callout-option"
                    data-kind={key}
                  >
                    <Item className="size-4" />
                    {CALLOUT_STYLES[key].label}
                  </DropdownMenuItem>
                )
              })}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <Icon className="size-4" aria-label={label} />
        )}
      </span>
      <NodeViewContent className="paper-callout-body" />
    </NodeViewWrapper>
  )
}
