import { ChevronRight } from 'lucide-react'
import type { Page } from '@shared/api'
import { displayTitle } from '@shared/titles'
import { IconBadge } from '@/components/icon-picker'
import { pageCrumbs } from '@/lib/page-meta'
import { useWorkspace } from '@/lib/workspace'

/** Space › Folder › Page above a page. The space and folders open in the sidebar. */
export function PageBreadcrumbs({
  page,
  title
}: {
  page: Page
  title: string
}): React.JSX.Element | null {
  const { trees, selectSpace, selectFolder } = useWorkspace()
  const crumbs = pageCrumbs(trees[page.spaceId], page.folderId)
  if (crumbs.length === 0) return null
  return (
    <nav
      aria-label="Breadcrumbs"
      className="paper-crumbs -ml-1.5 flex min-w-0 items-center gap-0.5"
    >
      {crumbs.map((crumb) => (
        <span key={crumb.id} className="flex min-w-0 items-center gap-0.5">
          <button
            type="button"
            className="paper-crumb max-w-40 truncate"
            title={crumb.label}
            onClick={() =>
              crumb.kind === 'space' ? selectSpace(crumb.id) : selectFolder(page.spaceId, crumb.id)
            }
          >
            {crumb.label}
          </button>
          <ChevronRight className="size-3 shrink-0 opacity-50" />
        </span>
      ))}
      <span
        className="paper-crumb flex min-w-0 items-center gap-1.5 text-foreground/85"
        aria-current="page"
      >
        <IconBadge icon={page.icon} color={page.iconColor} variant="plain" className="size-4" />
        <span className="truncate">{displayTitle(title || page.title)}</span>
      </span>
    </nav>
  )
}
