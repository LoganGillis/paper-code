import { FileUp, FolderInput, Route } from 'lucide-react'
import { useState } from 'react'
import type { FolderNode, PageSummary, SpaceTree } from '@shared/api'
import { LockHint } from '@/components/lock-hint'
import { PageToolItems } from '@/components/page-tool-items'
import { ContextMenuItem, ContextMenuSeparator } from '@/components/ui/context-menu'
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { dragHasFiles, readDroppedFiles } from '@/lib/import-files'
import { errorText, showError } from '@/lib/notify'
import { folderPath } from '@/lib/page-refs'
import { SIDEBAR_TOOLS, toolPage } from '@/lib/page-tools'
import { openToolDialog } from '@/lib/tool-dialogs'
import { firstLockedPage } from '@/lib/tree-locks'
import { useWorkspace } from '@/lib/workspace'

type Menu = 'dropdown' | 'context'

function parts(menu: Menu): {
  Item: typeof DropdownMenuItem
  Separator: typeof DropdownMenuSeparator
} {
  return menu === 'dropdown'
    ? { Item: DropdownMenuItem, Separator: DropdownMenuSeparator }
    : { Item: ContextMenuItem, Separator: ContextMenuSeparator }
}

/** The page tools a sidebar page menu adds after its own items. */
export function SidebarPageTools({
  menu,
  page,
  spaceId
}: {
  menu: Menu
  page: PageSummary
  spaceId: string
}): React.JSX.Element {
  return (
    <PageToolItems menu={menu} page={toolPage(page, spaceId)} options={SIDEBAR_TOOLS} separated />
  )
}

/** Import, move, and copy path for a folder's menus. */
export function FolderToolItems({
  menu,
  folder,
  spaceId
}: {
  menu: Menu
  folder: FolderNode
  spaceId: string
}): React.JSX.Element {
  const { trees, tools } = useWorkspace()
  const { Item, Separator } = parts(menu)
  const locked = firstLockedPage(folder)
  return (
    <>
      <Separator />
      <Item onSelect={() => void tools.importFromDialog(spaceId, folder.id)}>
        <FileUp className="size-3.5" />
        Import files here…
      </Item>
      <Item
        disabled={Boolean(locked)}
        onSelect={() =>
          openToolDialog({
            kind: 'move',
            subject: { kind: 'folder', id: folder.id, parentId: folder.parentId },
            spaceId,
            title: folder.name
          })
        }
      >
        <FolderInput className="size-3.5" />
        Move to…
        {locked ? <LockHint>Has a locked page</LockHint> : null}
      </Item>
      <Item
        onSelect={() => {
          navigator.clipboard
            .writeText(folderPath(folder.id, spaceId, trees))
            .catch((cause) => showError(errorText(cause, 'Could not copy to the clipboard')))
        }}
      >
        <Route className="size-3.5" />
        Copy path
      </Item>
    </>
  )
}

/** Import for a space's menus. */
export function SpaceToolItems({ menu, tree }: { menu: Menu; tree: SpaceTree }): React.JSX.Element {
  const { tools } = useWorkspace()
  const { Item } = parts(menu)
  return (
    <Item onSelect={() => void tools.importFromDialog(tree.space.id, null)}>
      <FileUp className="size-3.5" />
      Import files…
    </Item>
  )
}

/**
 * Takes files dropped from outside the app and imports them into the space, or into the folder
 * dropped on (the nearest element with `data-folder-id`). Tree drags pass through untouched.
 */
export function FileDropTarget({
  spaceId,
  children
}: {
  spaceId: string
  children: React.ReactNode
}): React.JSX.Element {
  const { tools } = useWorkspace()
  const [dropping, setDropping] = useState(false)
  return (
    <div
      className="tools-file-drop"
      data-dropping={dropping ? '' : undefined}
      onDragOverCapture={(event) => {
        if (!dragHasFiles(event.dataTransfer)) return
        event.preventDefault()
        event.dataTransfer.dropEffect = 'copy'
        setDropping(true)
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropping(false)
      }}
      onDropCapture={(event) => {
        if (!dragHasFiles(event.dataTransfer)) return
        event.preventDefault()
        event.stopPropagation()
        setDropping(false)
        const folder = (event.target as Element).closest?.('[data-folder-id]')
        const folderId = folder?.getAttribute('data-folder-id') ?? null
        const files = event.dataTransfer.files
        void readDroppedFiles(files).then((picked) => tools.importFiles(spaceId, folderId, picked))
      }}
    >
      {children}
    </div>
  )
}
