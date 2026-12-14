import { ClipboardPaste, FileUp, FolderOpen, FolderPlus } from 'lucide-react'
import type { PageType } from '@shared/api'
import { PAGE_TYPES } from '@shared/page-types'
import { ContextMenuItem } from '@/components/ui/context-menu'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { NamedIcon } from '@/lib/lucide-icons'
import { newMenuEntries, type NewMenuAction } from '@/lib/new-menu'
import { useWorkspace } from '@/lib/workspace'

/**
 * The items of a "New" menu, built from PAGE_TYPES, for a dropdown or a context menu. With a
 * `target`, the clipboard and file items make a page of any type and import many files there.
 */
export function NewMenuItems({
  menu,
  onCreate,
  onPasteJson,
  onOpenFile,
  onNewFolder,
  target
}: {
  menu: 'dropdown' | 'context'
  onCreate: (type: PageType) => void
  onPasteJson: () => void
  onOpenFile: () => void
  onNewFolder?: () => void
  target?: { spaceId: string; folderId?: string | null; newTab?: boolean }
}): React.JSX.Element {
  const { tools } = useWorkspace()
  const Item = menu === 'dropdown' ? DropdownMenuItem : ContextMenuItem
  const run = (action: NewMenuAction): void => {
    if (action.kind === 'create') onCreate(action.type)
    else if (action.kind === 'paste-json') onPasteJson()
    else if (action.kind === 'open-file') onOpenFile()
    else if (action.kind === 'paste' && target) {
      void tools.createPageFromClipboard(target.spaceId, {
        folderId: target.folderId,
        newTab: target.newTab
      })
    } else if (action.kind === 'import-files' && target) {
      void tools.importFromDialog(target.spaceId, target.folderId)
    } else if (action.kind === 'new-folder') onNewFolder?.()
  }
  return (
    <>
      {newMenuEntries({ withFolder: onNewFolder != null, importAll: target != null }).map(
        (entry) => (
          <Item key={entry.key} onSelect={() => run(entry.action)}>
            {entry.action.kind === 'create' ? (
              <NamedIcon name={PAGE_TYPES[entry.action.type].icon} className="size-3.5" />
            ) : entry.action.kind === 'paste-json' || entry.action.kind === 'paste' ? (
              <ClipboardPaste className="size-3.5" />
            ) : entry.action.kind === 'open-file' ? (
              <FolderOpen className="size-3.5" />
            ) : entry.action.kind === 'import-files' ? (
              <FileUp className="size-3.5" />
            ) : (
              <FolderPlus className="size-3.5" />
            )}
            {entry.label}
          </Item>
        )
      )}
    </>
  )
}
