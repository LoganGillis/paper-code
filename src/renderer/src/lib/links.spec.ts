import { describe, expect, it } from 'vitest'
import { linkHref } from '@/lib/links'

describe('linkHref', () => {
  it('keeps web and mail links', () => {
    expect(linkHref(' https://example.com/a?b=1 ')).toBe('https://example.com/a?b=1')
    expect(linkHref('http://x.y')).toBe('http://x.y')
    expect(linkHref('mailto:a@b.c')).toBe('mailto:a@b.c')
  })

  it('adds a scheme to bare domains and addresses', () => {
    expect(linkHref('example.com')).toBe('https://example.com')
    expect(linkHref('docs.example.com:8080/path#x')).toBe('https://docs.example.com:8080/path#x')
    expect(linkHref('me@example.com')).toBe('mailto:me@example.com')
  })

  it('refuses scripts, files, and plain words', () => {
    expect(linkHref('javascript:alert(1)')).toBe('')
    expect(linkHref('file:///etc/passwd')).toBe('')
    expect(linkHref('paper://page/x')).toBe('')
    expect(linkHref('hello')).toBe('')
    expect(linkHref('')).toBe('')
  })
})
