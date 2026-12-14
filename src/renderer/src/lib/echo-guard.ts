export type EchoGuard = {
  /** Records a value the editor just handed to its parent. */
  sent: (value: string) => void
  /** True when `value` is one the editor sent (its own save coming back); forgets anything older. */
  isEcho: (value: string) => boolean
  /** Forgets every emission; `value` becomes the only known one. */
  reset: (value: string) => void
}

/**
 * Tells an editor's own saves apart from outside changes. A save can come back as `content` after
 * the user has typed more, so comparing with the editor's current text is not enough.
 */
export function createEchoGuard(initial: string, limit = 24): EchoGuard {
  let known: string[] = [initial]
  return {
    sent(value) {
      known.push(value)
      if (known.length > limit) known = known.slice(known.length - limit)
    },
    isEcho(value) {
      const at = known.lastIndexOf(value)
      if (at < 0) return false
      known = known.slice(at)
      return true
    },
    reset(value) {
      known = [value]
    }
  }
}
