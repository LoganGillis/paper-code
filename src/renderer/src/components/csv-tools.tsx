import { Filter, Search, Wrench } from 'lucide-react'
import type { CsvGridHandle, CsvTool } from '@/components/csv-editor'
import { EditorBarButton } from '@/components/editor-bar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { isMac } from '@/lib/platform'

const TOOLS: Array<{ id: CsvTool; label: string } | 'separator'> = [
  { id: 'dedupe', label: 'Remove duplicate rows' },
  { id: 'remove-empty', label: 'Remove empty rows and columns' },
  { id: 'trim-all', label: 'Trim spaces in every cell' },
  'separator',
  { id: 'promote-header', label: 'Use first row as header' },
  { id: 'demote-header', label: 'Use header as first row' },
  { id: 'row-numbers', label: 'Add row numbers' },
  { id: 'transpose', label: 'Transpose' }
]

/** Find, Filter and Tools for a CSV page's bar. They act on the page's grid. */
export function CsvTools({
  grid,
  locked
}: {
  grid: React.RefObject<CsvGridHandle | null>
  locked: boolean
}): React.JSX.Element {
  const mod = isMac() ? '⌘' : 'Ctrl+'
  return (
    <>
      <EditorBarButton
        className="text-muted-foreground"
        aria-label="Find in table"
        title={`Find (${mod}F)`}
        onClick={() => grid.current?.find()}
      >
        <Search />
        Find
      </EditorBarButton>
      <EditorBarButton
        className="text-muted-foreground"
        aria-label="Filter rows"
        title={`Filter rows (${isMac() ? '⇧⌘L' : 'Ctrl+Shift+L'})`}
        onClick={() => grid.current?.toggleFilter()}
      >
        <Filter />
        Filter
      </EditorBarButton>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <EditorBarButton className="text-muted-foreground" aria-label="Table tools">
            <Wrench />
            Tools
          </EditorBarButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="w-60"
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            grid.current?.focus()
          }}
        >
          {locked ? (
            <DropdownMenuLabel className="text-[12px] font-normal text-muted-foreground">
              Unlock the page to change the table.
            </DropdownMenuLabel>
          ) : null}
          {TOOLS.map((tool, index) =>
            tool === 'separator' ? (
              <DropdownMenuSeparator key={`sep-${index}`} />
            ) : (
              <DropdownMenuItem
                key={tool.id}
                disabled={locked}
                onSelect={() => grid.current?.tool(tool.id)}
              >
                {tool.label}
              </DropdownMenuItem>
            )
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled={locked} onSelect={() => grid.current?.undo()}>
            Undo last change
            <DropdownMenuShortcut>{mod}Z</DropdownMenuShortcut>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  )
}
