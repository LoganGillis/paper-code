import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'

type Props = {
  children: ReactNode
  /** What broke, e.g. "This page"; shown in the message. */
  label: string
  /** An extra way out, shown next to Try again. */
  action?: { label: string; run: () => void }
  /** Keeps a draggable title strip, for when the whole window is replaced. */
  chrome?: boolean
}

/** Catches a render error below it and shows a quiet way out instead of a blank window. */
export class ErrorBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(error, info.componentStack)
  }

  render(): ReactNode {
    if (!this.state.failed) return this.props.children
    const { label, action, chrome } = this.props
    return (
      <div className="flex h-full flex-col">
        {chrome ? <div className="app-drag h-11 shrink-0" /> : null}
        <div
          role="alert"
          className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center text-sm text-muted-foreground"
        >
          <p>{label} could not be shown.</p>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => this.setState({ failed: false })}
            >
              Try again
            </Button>
            {action ? (
              <Button type="button" variant="ghost" size="sm" onClick={action.run}>
                {action.label}
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    )
  }
}
