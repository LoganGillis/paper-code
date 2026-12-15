import { useRef, useState } from 'react'
import {
  ArrowDownAZ,
  Braces,
  ChevronDown,
  ClipboardPaste,
  Minimize2,
  Quote,
  TextQuote,
  Wrench
} from 'lucide-react'
import type { JsonIndent } from '@shared/json-text'
import { lockHint } from '@shared/locks'
import { EditorBarButton } from '@/components/editor-bar'
import { LockHint } from '@/components/lock-hint'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { loadJsonIndent } from '@/lib/json-actions'
import { isMac } from '@/lib/platform'

/** How the tool shortcuts read: Option-Shift on a Mac, Alt+Shift elsewhere. */
function keys(letter: string): string {
  return isMac() ? `⌥⇧${letter}` : `Alt+Shift+${letter}`
}

function Hint({ children }: { children: React.ReactNode }): React.JSX.Element {
  return <span className="ml-auto pl-3 text-xs font-normal text-muted-foreground">{children}</span>
}

/** The JSON page's tools in its bar: Paste, Format with its indent, and the Tools menu. */
export function JsonTools({
  locked,
  textView,
  hasSelection,
  onPaste,
  onFormat,
  onIndent,
  onMinify,
  onSortKeys,
  onEscape,
  onUnescape,
  onFocusEditor
}: {
  locked: boolean
  /** True while the text editor shows: escaping works on its selection. */
  textView: boolean
  hasSelection: () => boolean
  onPaste: () => void
  onFormat: () => void
  /** Remembers the indent and formats with it. */
  onIndent: (indent: JsonIndent) => void
  onMinify: () => void
  onSortKeys: () => void
  onEscape: () => void
  onUnescape: () => void
  /** Puts focus back in the text editor after a tool changed its selection. */
  onFocusEditor: () => void
}): React.JSX.Element {
  const [indent, setIndent] = useState<JsonIndent>(2)
  const [selected, setSelected] = useState(false)
  const backToEditor = useRef(false)
  const canEscape = !locked && textView && selected
  const escapeHint = locked ? (
    <LockHint>{lockHint('change')}</LockHint>
  ) : canEscape ? null : (
    <Hint>{textView ? 'Select text first' : 'In Text view'}</Hint>
  )

  return (
    <>
      <EditorBarButton
        className="text-muted-foreground"
        disabled={locked}
        aria-label="Paste JSON from clipboard"
        onClick={onPaste}
      >
        <ClipboardPaste />
        Paste
      </EditorBarButton>
      <div className="flex items-center">
        <EditorBarButton
          className="rounded-r-none pr-1.5 text-muted-foreground"
          disabled={locked}
          aria-label="Format JSON"
          title={`Format (${keys('F')})`}
          onClick={onFormat}
        >
          <Braces />
          Format
        </EditorBarButton>
        <DropdownMenu
          onOpenChange={(open) => {
            if (open) setIndent(loadJsonIndent())
          }}
        >
          <DropdownMenuTrigger asChild>
            <EditorBarButton
              className="rounded-l-none px-1 text-muted-foreground"
              disabled={locked}
              aria-label="Indent for Format"
            >
              <ChevronDown />
            </EditorBarButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-[9rem]">
            <DropdownMenuLabel>Indent</DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={String(indent)}
              onValueChange={(value) => onIndent(value === '4' ? 4 : value === 'tab' ? 'tab' : 2)}
            >
              <DropdownMenuRadioItem value="2">2 spaces</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="4">4 spaces</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="tab">Tabs</DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <DropdownMenu
        onOpenChange={(open) => {
          if (open) setSelected(hasSelection())
        }}
      >
        <DropdownMenuTrigger asChild>
          <EditorBarButton className="text-muted-foreground" aria-label="JSON tools">
            <Wrench />
            Tools
            <ChevronDown className="opacity-70" />
          </EditorBarButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          onCloseAutoFocus={(event) => {
            if (!backToEditor.current) return
            backToEditor.current = false
            event.preventDefault()
            onFocusEditor()
          }}
        >
          <DropdownMenuItem disabled={locked} onSelect={onMinify}>
            <Minimize2 className="size-3.5" />
            Minify
            {locked ? (
              <LockHint>{lockHint('change')}</LockHint>
            ) : (
              <DropdownMenuShortcut>{keys('M')}</DropdownMenuShortcut>
            )}
          </DropdownMenuItem>
          <DropdownMenuItem disabled={locked} onSelect={onSortKeys}>
            <ArrowDownAZ className="size-3.5" />
            Sort keys
            {locked ? (
              <LockHint>{lockHint('change')}</LockHint>
            ) : (
              <DropdownMenuShortcut>{keys('S')}</DropdownMenuShortcut>
            )}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            disabled={!canEscape}
            onSelect={() => {
              backToEditor.current = true
              onEscape()
            }}
          >
            <Quote className="size-3.5" />
            Escape selection
            {escapeHint}
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={!canEscape}
            onSelect={() => {
              backToEditor.current = true
              onUnescape()
            }}
          >
            <TextQuote className="size-3.5" />
            Unescape selection
            {escapeHint}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  )
}
