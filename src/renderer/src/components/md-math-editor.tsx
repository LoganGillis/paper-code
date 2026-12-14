import { useMemo, useState } from 'react'
import katex from 'katex'
import { Button } from '@/components/ui/button'
import { Kbd } from '@/components/ui/kbd'
import { modSymbol } from '@/lib/platform'

export type MathTarget = {
  kind: 'inline' | 'block'
  /** Position of the node being edited, or null to insert a new one at the caret. */
  pos: number | null
  latex: string
  top: number
  left: number
}

export const KATEX_OPTIONS = { throwOnError: false, strict: 'ignore', trust: false } as const

export function MathEditor({
  target,
  onSave,
  onRemove,
  onClose
}: {
  target: MathTarget
  onSave: (latex: string) => void
  onRemove: () => void
  onClose: () => void
}): React.JSX.Element {
  const [latex, setLatex] = useState(target.latex)
  const preview = useMemo(() => {
    if (!latex.trim()) return ''
    try {
      return katex.renderToString(latex, { ...KATEX_OPTIONS, displayMode: target.kind === 'block' })
    } catch {
      return ''
    }
  }, [latex, target.kind])

  return (
    <div
      className="paper-float absolute z-30 w-[22rem] rounded-xl p-2"
      style={{ top: target.top, left: target.left }}
      onMouseDown={(event) => {
        if (!(event.target instanceof HTMLTextAreaElement)) event.preventDefault()
      }}
    >
      <textarea
        autoFocus
        value={latex}
        rows={target.kind === 'block' ? 3 : 1}
        spellCheck={false}
        aria-label={target.kind === 'block' ? 'Block equation' : 'Inline equation'}
        placeholder="E = mc^2"
        className="w-full resize-none rounded-md border border-input bg-background px-2 py-1.5 font-mono text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
        onChange={(event) => setLatex(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            onClose()
          } else if (
            event.key === 'Enter' &&
            (target.kind === 'inline' || event.metaKey || event.ctrlKey)
          ) {
            event.preventDefault()
            onSave(latex.trim())
          }
        }}
      />
      <div
        className="paper-math-preview my-1.5 min-h-8 overflow-x-auto rounded-md px-2 py-1 text-center"
        aria-hidden
        // KaTeX output with `trust: false` holds no links or scripts.
        dangerouslySetInnerHTML={{ __html: preview }}
      />
      <div className="flex items-center gap-1.5">
        <span className="flex-1 text-[11px] text-muted-foreground">
          {target.kind === 'block' ? (
            <>
              <Kbd>{modSymbol()}</Kbd> <Kbd>↵</Kbd> to save
            </>
          ) : (
            <>
              <Kbd>↵</Kbd> to save
            </>
          )}
        </span>
        {target.pos !== null ? (
          <Button type="button" size="sm" variant="ghost" onClick={onRemove}>
            Remove
          </Button>
        ) : null}
        <Button
          type="button"
          size="sm"
          onClick={() => onSave(latex.trim())}
          disabled={!latex.trim()}
        >
          {target.pos === null ? 'Insert' : 'Save'}
        </Button>
      </div>
    </div>
  )
}
