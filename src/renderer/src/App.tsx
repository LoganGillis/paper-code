import { useEffect } from 'react'
import { displayTitle } from '@shared/titles'
import { ConfirmProvider } from '@/components/confirm-dialog'
import { ErrorBoundary } from '@/components/error-boundary'
import { JsonPreviewProvider } from '@/components/json-preview-dialog'
import { PageView } from '@/components/page-view'
import { PageToolDialogs } from '@/components/page-tool-dialogs'
import { SavedFlashProvider } from '@/components/saved-flash'
import { Sidebar } from '@/components/sidebar'
import { TabBar } from '@/components/tab-bar'
import { Toaster } from '@/components/ui/sonner'
import { isDeskPageId } from '@/lib/desk'
import { WorkspaceProvider, useWorkspace } from '@/lib/workspace'

function Shell(): React.JSX.Element {
  const { ready, page } = useWorkspace()

  useEffect(() => {
    if (!window.api?.setTitle) return
    if (!page || isDeskPageId(page.id)) window.api.setTitle('Paper')
    else window.api.setTitle(`Paper - ${displayTitle(page.title)}`)
  }, [page])

  if (!ready) {
    return (
      <div className="flex h-full flex-col">
        <div className="app-drag h-11 shrink-0" />
        <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
          Opening your desk…
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-full">
      <Sidebar />
      <main className="paper-page flex min-w-0 flex-1 flex-col">
        <TabBar />
        <div className="min-h-0 flex-1">
          <PageView />
        </div>
      </main>
      <PageToolDialogs />
    </div>
  )
}

// Tab state is the likeliest thing to keep a broken window broken across reloads.
function closeAllTabs(): void {
  for (const key of ['paper.tabs', 'paper.activePageId', 'paper.beside']) {
    window.localStorage.removeItem(key)
  }
  window.location.reload()
}

function App(): React.JSX.Element {
  return (
    <ConfirmProvider>
      <JsonPreviewProvider>
        <ErrorBoundary label="Paper" chrome action={{ label: 'Close all tabs', run: closeAllTabs }}>
          <WorkspaceProvider>
            <SavedFlashProvider>
              <Shell />
            </SavedFlashProvider>
          </WorkspaceProvider>
        </ErrorBoundary>
        <Toaster position="bottom-right" />
      </JsonPreviewProvider>
    </ConfirmProvider>
  )
}

export default App
