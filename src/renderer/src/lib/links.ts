const SCHEME = /^[a-z][a-z0-9+.-]*:(?!\d)/i

/**
 * What a typed link should point at: `example.com` gets `https://`, an address gets `mailto:`,
 * and `javascript:`-style schemes are refused (empty string).
 */
export function linkHref(input: string): string {
  const text = input.trim()
  if (!text) return ''
  if (SCHEME.test(text)) {
    return /^(https?|mailto):/i.test(text) ? text : ''
  }
  if (/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(text)) return `mailto:${text}`
  if (/^[\w-]+(\.[\w-]+)+(?::\d+)?(?:[/?#]\S*)?$/.test(text)) return `https://${text}`
  return ''
}

/** Opens a link in the default app. Main only lets `http`, `https` and `mailto` through. */
export function openLink(href: string): void {
  if (!linkHref(href)) return
  window.open(href, '_blank', 'noopener')
}
