import { useEffect, useState } from 'react'
import { Archive, BookOpen, Plus, Search, Settings, Trash2 } from 'lucide-react'
import { SpaceSection } from '@/components/file-tree'
import { TreeFocusProvider } from '@/components/tree-focus'
import { SearchDialog } from '@/components/search-dialog'
import { FileDropTarget } from '@/components/tree-tool-items'
import { SettingsDialog } from '@/components/settings-dialog'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Kbd, KbdGroup } from '@/components/ui/kbd'
import { ScrollArea } from '@/components/ui/scroll-area'
import { NAME_MAX } from '@/lib/pages'
import { isMac, modSymbol } from '@/lib/platform'
import { cn } from '@/lib/utils'
import { useWorkspace } from '@/lib/workspace'

export function Sidebar(): React.JSX.Element {
  const {
    spaces,
    trees,
    createSpace,
    openGuide,
    showArchived,
    setShowArchived,
    showTrash,
    setShowTrash
  } = useWorkspace()
  const [newSpaceName, setNewSpaceName] = useState('')
  const [spaceOpen, setSpaceOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setSearchOpen(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <aside className="sidebar-rail z-10 flex h-full w-[272px] shrink-0 flex-col bg-sidebar">
      <div
        className={cn(
          'app-drag flex h-11 shrink-0 items-center gap-1 px-2',
          isMac() && 'pl-[92px]'
        )}
      >
        <Button
          type="button"
          variant="ghost"
          className="app-no-drag h-7 flex-1 justify-start gap-2 px-2 text-muted-foreground"
          onClick={() => setSearchOpen(true)}
        >
          <Search className="size-4" />
          <span className="text-[13px]">Search</span>
          <KbdGroup className="ml-auto">
            <Kbd>{modSymbol()}</Kbd>
            <Kbd>K</Kbd>
          </KbdGroup>
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="app-no-drag size-7"
          aria-label="Create space"
          onClick={() => setSpaceOpen(true)}
        >
          <Plus className="size-4" />
        </Button>
      </div>

      <ScrollArea className="min-h-0 flex-1">
        <TreeFocusProvider>
          {spaces.length === 0 ? (
            <div className="flex min-h-[12rem] items-center justify-center px-4 text-center text-sm text-muted-foreground">
              Create a space to begin.
            </div>
          ) : (
            spaces.map((space) =>
              trees[space.id] ? (
                <FileDropTarget key={space.id} spaceId={space.id}>
                  <SpaceSection tree={trees[space.id]} />
                </FileDropTarget>
              ) : null
            )
          )}
        </TreeFocusProvider>
      </ScrollArea>

      <div className="flex items-center justify-between px-2 py-2">
        <div className="flex items-center gap-0.5">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8"
            aria-label="Guide"
            onClick={() => openGuide()}
          >
            <BookOpen />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className={cn(
              'size-8',
              showArchived && 'bg-foreground/10 text-foreground ring-1 ring-foreground/25'
            )}
            aria-label={showArchived ? 'Hide archive' : 'Show archive'}
            aria-pressed={showArchived}
            onClick={() => {
              setShowTrash(false)
              setShowArchived(!showArchived)
            }}
          >
            <Archive />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className={cn(
              'size-8',
              showTrash && 'bg-foreground/10 text-foreground ring-1 ring-foreground/25'
            )}
            aria-label={showTrash ? 'Hide trash' : 'Show trash'}
            aria-pressed={showTrash}
            onClick={() => {
              setShowArchived(false)
              setShowTrash(!showTrash)
            }}
          >
            <Trash2 />
          </Button>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-8"
          aria-label="Settings"
          onClick={() => setSettingsOpen(true)}
        >
          <Settings />
        </Button>
      </div>

      <Dialog
        open={spaceOpen}
        onOpenChange={(open) => {
          setSpaceOpen(open)
          if (!open) setNewSpaceName('')
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New space</DialogTitle>
            <DialogDescription>
              A space holds folders, pages, and its own secrets.
            </DialogDescription>
          </DialogHeader>
          <form
            className="mt-4 grid gap-3"
            onSubmit={(event) => {
              event.preventDefault()
              const name = newSpaceName.trim()
              if (!name) return
              void createSpace(name)
              setNewSpaceName('')
              setSpaceOpen(false)
            }}
          >
            <Input
              autoFocus
              maxLength={NAME_MAX}
              value={newSpaceName}
              onChange={(event) => setNewSpaceName(event.target.value)}
              placeholder="Workshop"
            />
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setSpaceOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={!newSpaceName.trim()}>
                Create
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <SearchDialog
        open={searchOpen}
        onOpenChange={setSearchOpen}
        onOpenSettings={() => setSettingsOpen(true)}
      />
      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
    </aside>
  )
}
