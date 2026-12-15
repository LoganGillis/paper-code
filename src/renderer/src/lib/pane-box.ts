import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import type { Box } from '@/lib/output-dock'

/**
 * The size of an element, kept current. A hidden pane (a tab in the background) reports
 * nothing, so it keeps the size it last had and does not change layout while out of sight.
 */
export function usePaneBox<T extends HTMLElement>(): [RefObject<T | null>, Box | null] {
  const ref = useRef<T | null>(null)
  const [box, setBox] = useState<Box | null>(null)

  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    const read = (): void => {
      const width = element.clientWidth
      const height = element.clientHeight
      if (width === 0 && height === 0) return
      setBox((current) =>
        current && current.width === width && current.height === height
          ? current
          : { width, height }
      )
    }
    read()
    // Observers run before paint; rendering now keeps a resize from showing one stale frame.
    const observer = new ResizeObserver(() => flushSync(read))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  return [ref, box]
}
