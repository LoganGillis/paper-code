const WORD_CHAR = /[\p{L}\p{M}\p{N}'’]/u
const QUOTE = /['’]/

/** The word in `text` that contains (or ends at) `offset`, without surrounding apostrophes. */
export function wordAt(
  text: string,
  offset: number
): { from: number; to: number; word: string } | null {
  const at = Math.max(0, Math.min(offset, text.length))
  let from = at
  let to = at
  while (from > 0 && WORD_CHAR.test(text[from - 1] ?? '')) from -= 1
  while (to < text.length && WORD_CHAR.test(text[to] ?? '')) to += 1
  while (from < to && QUOTE.test(text[from] ?? '')) from += 1
  while (to > from && QUOTE.test(text[to - 1] ?? '')) to -= 1
  const word = text.slice(from, to)
  if (!/\p{L}/u.test(word)) return null
  return { from, to, word }
}
