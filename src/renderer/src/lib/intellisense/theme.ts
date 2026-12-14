import { EditorView } from '@codemirror/view'

/**
 * The accent-coloured parts of the completion list and tooltips. The paper card itself is in
 * `main.css`, next to the rest of the editor's tooltip styles.
 */
export function intellisenseTheme(
  dark: boolean,
  accent: string
): ReturnType<typeof EditorView.theme> {
  const strong = dark ? `color-mix(in oklab, ${accent} 55%, white)` : accent
  const glyph = (content: string): Record<string, string> => ({ content: `'${content}'` })
  return EditorView.theme(
    {
      '.cm-completionMatchedText': { textDecoration: 'none', color: strong, fontWeight: '600' },
      '.cm-completionIcon': {
        width: '1.1em',
        paddingRight: '0.55em',
        opacity: '0.55',
        fontSize: '11px',
        flex: 'none'
      },
      '.cm-completionIcon-column:after': glyph('▥'),
      '.cm-completionIcon-value:after': glyph('“'),
      '.cm-completionIcon-page:after': glyph('▤'),
      '.cm-completionIcon-secret:after': glyph('✱'),
      '.paper-tip-active': {
        color: strong,
        fontWeight: '600',
        textDecoration: 'underline',
        textUnderlineOffset: '3px'
      }
    },
    { dark }
  )
}
