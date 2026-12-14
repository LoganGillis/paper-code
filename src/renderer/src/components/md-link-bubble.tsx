import { useEffect, useState } from 'react'
import type { Editor } from '@tiptap/core'
import { Check, Copy, ExternalLink, Pencil, Unlink } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { copyText } from '@/lib/clipboard'
import type { LinkTarget } from '@/lib/link-target'
import { linkHref, openLink } from '@/lib/links'

export function LinkBubble({
  editor,
  target,
  onClose
}: {
  editor: Editor
  target: LinkTarget
  onClose: () => void
}): React.JSX.Element {
  const [editing, setEditing] = useState(target.editing || !target.href)
  const [draft, setDraft] = useState(target.href)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    setDraft(target.href)
    setEditing(target.editing || !target.href)
  }, [target.from, target.to, target.href, target.editing])

  const apply = (): void => {
    const href = linkHref(draft)
    const chain = editor.chain().focus().setTextSelection({ from: target.from, to: target.to })
    if (!href) chain.extendMarkRange('link').unsetLink().run()
    else if (target.from === target.to) {
      chain
        .insertContent({
          type: 'text',
          text: draft.trim(),
          marks: [{ type: 'link', attrs: { href } }]
        })
        .run()
    } else chain.extendMarkRange('link').setLink({ href }).run()
    setEditing(false)
    onClose()
  }

  return (
    <div
      className="paper-float absolute z-30 flex max-w-[26rem] items-center gap-0.5 rounded-lg p-1"
      style={{ top: target.top, left: target.left }}
      onMouseDown={(event) => {
        if (!(event.target instanceof HTMLInputElement)) event.preventDefault()
      }}
    >
      {editing ? (
        <Input
          autoFocus
          value={draft}
          placeholder="Paste or type a link"
          className="h-7 w-72 text-[13px]"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              apply()
            }
            if (event.key === 'Escape') {
              event.preventDefault()
              onClose()
              editor.commands.focus()
            }
          }}
        />
      ) : (
        <span
          className="max-w-64 truncate px-1.5 text-[12.5px] text-muted-foreground"
          title={target.href}
        >
          {target.href}
        </span>
      )}
      {editing ? (
        <BubbleButton label="Apply link" onClick={apply}>
          <Check className="size-3.5" />
        </BubbleButton>
      ) : (
        <>
          <BubbleButton label="Open link" onClick={() => openLink(target.href)}>
            <ExternalLink className="size-3.5" />
          </BubbleButton>
          <BubbleButton
            label={copied ? 'Copied' : 'Copy link'}
            onClick={() =>
              void copyText(target.href).then((ok) => {
                if (ok) setCopied(true)
              })
            }
          >
            {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
          </BubbleButton>
          {editor.isEditable ? (
            <>
              <BubbleButton label="Edit link" onClick={() => setEditing(true)}>
                <Pencil className="size-3.5" />
              </BubbleButton>
              <BubbleButton
                label="Remove link"
                onClick={() => {
                  editor
                    .chain()
                    .focus()
                    .setTextSelection({ from: target.from, to: target.to })
                    .extendMarkRange('link')
                    .unsetLink()
                    .run()
                  onClose()
                }}
              >
                <Unlink className="size-3.5" />
              </BubbleButton>
            </>
          ) : null}
        </>
      )}
    </div>
  )
}

function BubbleButton({
  label,
  onClick,
  children
}: {
  label: string
  onClick: () => void
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
      onClick={onClick}
    >
      {children}
    </button>
  )
}
