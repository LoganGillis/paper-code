import { useEffect, useRef, useState } from 'react'
import { NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react'
import type { ReactNodeViewProps } from '@tiptap/react'
import { AlignCenter, AlignLeft, AlignRight, ImagePlus, Text } from 'lucide-react'
import {
  MIN_IMAGE_WIDTH,
  imageAlign,
  imageWidth,
  isImageSrc,
  type ImageAlign
} from '@shared/markdown-attrs'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { IMAGE_TYPES, imageFileToDataUrl } from '@/lib/image-data'
import { altFromName } from '@/lib/image-insert'
import { PaperImage } from '@/lib/md-schema'
import { errorText, showError } from '@/lib/notify'
import { cn } from '@/lib/utils'
import { useEditable } from '@/lib/use-editable'

export const PaperImageView = PaperImage.extend({
  addNodeView() {
    return ReactNodeViewRenderer(ImageView)
  }
})

/** Opens the system picker for one image and resolves the chosen file. */
function pickImage(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = IMAGE_TYPES.join(',')
    input.onchange = () => resolve(input.files?.[0] ?? null)
    input.oncancel = () => resolve(null)
    input.click()
  })
}

const ALIGNS: Array<{ value: ImageAlign; label: string; icon: typeof AlignLeft }> = [
  { value: 'left', label: 'Align left', icon: AlignLeft },
  { value: 'center', label: 'Center', icon: AlignCenter },
  { value: 'right', label: 'Align right', icon: AlignRight }
]

function ImageView({
  node,
  updateAttributes,
  editor,
  selected
}: ReactNodeViewProps): React.JSX.Element {
  const canEdit = useEditable(editor)
  const src = isImageSrc(node.attrs.src) ? node.attrs.src : ''
  const align = imageAlign(node.attrs.align)
  const storedWidth = imageWidth(node.attrs.width)
  const [dragWidth, setDragWidth] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [caption, setCaption] = useState(String(node.attrs.caption ?? ''))
  const [alt, setAlt] = useState(String(node.attrs.alt ?? ''))
  const frame = useRef<HTMLDivElement>(null)

  useEffect(() => setCaption(String(node.attrs.caption ?? '')), [node.attrs.caption])
  useEffect(() => setAlt(String(node.attrs.alt ?? '')), [node.attrs.alt])

  const choose = async (): Promise<void> => {
    const file = await pickImage()
    if (!file) return
    setBusy(true)
    try {
      const { src: next } = await imageFileToDataUrl(file)
      updateAttributes({ src: next, alt: alt || altFromName(file.name) })
    } catch (cause) {
      showError(errorText(cause, 'Could not add the image'))
    } finally {
      setBusy(false)
    }
  }

  const startResize = (event: React.PointerEvent, side: 'left' | 'right'): void => {
    const box = frame.current
    const column = box?.parentElement
    if (!box || !column) return
    event.preventDefault()
    const handle = event.currentTarget as HTMLElement
    handle.setPointerCapture(event.pointerId)
    const startX = event.clientX
    const startWidth = box.getBoundingClientRect().width
    const maxWidth = column.getBoundingClientRect().width
    // A centred image grows on both sides, so the pointer moves half as far.
    const factor = align === 'center' ? 2 : 1
    let latest = startWidth
    const move = (next: PointerEvent): void => {
      const delta = (next.clientX - startX) * (side === 'right' ? 1 : -1) * factor
      latest = Math.round(Math.min(maxWidth, Math.max(MIN_IMAGE_WIDTH, startWidth + delta)))
      setDragWidth(latest)
    }
    const up = (): void => {
      handle.removeEventListener('pointermove', move)
      handle.removeEventListener('pointerup', up)
      handle.removeEventListener('pointercancel', up)
      setDragWidth(null)
      updateAttributes({ width: latest >= maxWidth - 1 ? null : latest })
    }
    handle.addEventListener('pointermove', move)
    handle.addEventListener('pointerup', up)
    handle.addEventListener('pointercancel', up)
  }

  if (!src) {
    return (
      <NodeViewWrapper className="paper-image my-3" data-align="center">
        <div
          contentEditable={false}
          className={cn(
            'flex items-center gap-3 rounded-lg border border-dashed border-border px-4 py-5 text-sm text-muted-foreground',
            selected && 'ring-2 ring-ring/40'
          )}
        >
          <ImagePlus className="size-5 shrink-0" />
          {canEdit ? (
            <>
              <span className="flex-1">Paste or drop an image, or</span>
              <button
                type="button"
                className="paper-code-chip rounded-md px-2 py-1 text-[13px] text-foreground"
                disabled={busy}
                onClick={() => void choose()}
              >
                {busy ? 'Adding…' : 'Choose a file'}
              </button>
            </>
          ) : (
            <span>No image</span>
          )}
        </div>
      </NodeViewWrapper>
    )
  }

  const width = dragWidth ?? storedWidth
  return (
    <NodeViewWrapper className="paper-image my-3" data-align={align}>
      <figure className="m-0" contentEditable={false}>
        <div
          ref={frame}
          className={cn('paper-image-frame group/image relative', selected && 'is-selected')}
          style={width ? { width } : undefined}
        >
          <img src={src} alt={alt} draggable={false} data-drag-handle="" />
          {canEdit ? (
            <>
              <span
                className="paper-image-handle left-1.5"
                onPointerDown={(event) => startResize(event, 'left')}
                aria-hidden
              />
              <span
                className="paper-image-handle right-1.5"
                onPointerDown={(event) => startResize(event, 'right')}
                aria-hidden
              />
              <div className="paper-image-tools absolute top-1.5 right-1.5 flex items-center gap-0.5 rounded-md p-0.5">
                {ALIGNS.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    aria-label={item.label}
                    title={item.label}
                    aria-pressed={align === item.value}
                    className={cn(
                      'inline-flex size-6 items-center justify-center rounded',
                      align === item.value && 'bg-accent'
                    )}
                    onClick={() => updateAttributes({ align: item.value })}
                  >
                    <item.icon className="size-3.5" />
                  </button>
                ))}
                <Popover>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      aria-label="Alt text"
                      title="Alt text"
                      className={cn(
                        'inline-flex size-6 items-center justify-center rounded',
                        alt && 'text-foreground'
                      )}
                    >
                      <Text className="size-3.5" />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent align="end" className="w-72 p-2">
                    <label className="mb-1 block text-[11px] text-muted-foreground">
                      Alt text, read aloud by screen readers
                    </label>
                    <Input
                      value={alt}
                      placeholder="Describe the image"
                      onChange={(event) => setAlt(event.target.value)}
                      onBlur={() => updateAttributes({ alt: alt.trim() })}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') updateAttributes({ alt: alt.trim() })
                      }}
                    />
                  </PopoverContent>
                </Popover>
              </div>
            </>
          ) : null}
        </div>
        {canEdit ? (
          <input
            className="paper-image-caption"
            value={caption}
            placeholder="Add a caption"
            aria-label="Caption"
            spellCheck
            onChange={(event) => setCaption(event.target.value)}
            onBlur={() => {
              if (caption !== node.attrs.caption) updateAttributes({ caption: caption.trim() })
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                updateAttributes({ caption: caption.trim() })
                editor.commands.focus()
              }
            }}
          />
        ) : caption ? (
          <figcaption className="paper-image-caption">{caption}</figcaption>
        ) : null}
      </figure>
    </NodeViewWrapper>
  )
}
