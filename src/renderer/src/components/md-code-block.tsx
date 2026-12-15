import { useState } from 'react'
import { CodeBlock } from '@tiptap/extension-code-block'
import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react'
import type { ReactNodeViewProps } from '@tiptap/react'
import { Check, ChevronDown, Copy } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList
} from '@/components/ui/command'
import { codeHighlightPlugin } from '@/lib/code-highlight'
import { CODE_LANGUAGES, languageLabel } from '@/lib/code-languages'
import { copyText } from '@/lib/clipboard'
import { cn } from '@/lib/utils'
import { useEditable } from '@/lib/use-editable'

/** The stored `codeBlock` node, with a language picker, a copy button, and highlighting. */
export const PaperCodeBlock = CodeBlock.extend({
  addOptions() {
    return { ...this.parent!(), enableTabIndentation: true, tabSize: 2 }
  },

  addProseMirrorPlugins() {
    return [...(this.parent?.() ?? []), codeHighlightPlugin(this.name)]
  },

  addNodeView() {
    return ReactNodeViewRenderer(CodeBlockView)
  }
})

function CodeBlockView({ node, updateAttributes, editor }: ReactNodeViewProps): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const canEdit = useEditable(editor)
  const language = typeof node.attrs.language === 'string' ? node.attrs.language : ''

  const copy = (): void => {
    void copyText(node.textContent).then((ok) => {
      if (!ok) return
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1200)
    })
  }

  return (
    <NodeViewWrapper className="paper-code-block group/code relative my-3">
      <div
        className="paper-code-bar absolute top-1.5 right-1.5 z-10 flex items-center gap-0.5"
        contentEditable={false}
      >
        {canEdit ? (
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                className="paper-code-chip inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[11px]"
                aria-label="Code language"
              >
                {languageLabel(language)}
                <ChevronDown className="size-3" />
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-52 p-1">
              <Command>
                <CommandInput placeholder="Language…" className="h-8" />
                <CommandList className="max-h-64">
                  <CommandEmpty>No language.</CommandEmpty>
                  {[{ id: '', label: 'Plain text' }, ...CODE_LANGUAGES].map((item) => (
                    <CommandItem
                      key={item.id || 'plain'}
                      value={`${item.label} ${item.id}`}
                      onSelect={() => {
                        updateAttributes({ language: item.id || null })
                        setOpen(false)
                        editor.commands.focus()
                      }}
                    >
                      <span className="flex-1">{item.label}</span>
                      {item.id === language || (!item.id && !language) ? (
                        <Check className="size-3.5" />
                      ) : null}
                    </CommandItem>
                  ))}
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
        ) : language ? (
          <span className="paper-code-chip inline-flex h-6 items-center rounded-md px-1.5 text-[11px]">
            {languageLabel(language)}
          </span>
        ) : null}
        <button
          type="button"
          className={cn(
            'paper-code-chip inline-flex size-6 items-center justify-center rounded-md',
            !copied && 'opacity-0 group-hover/code:opacity-100 focus-visible:opacity-100'
          )}
          aria-label={copied ? 'Copied' : 'Copy code'}
          title={copied ? 'Copied' : 'Copy'}
          onClick={copy}
        >
          {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
        </button>
      </div>
      <pre spellCheck={false}>
        <NodeViewContent<'code'> as="code" />
      </pre>
    </NodeViewWrapper>
  )
}
