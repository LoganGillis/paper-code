import type { Editor } from '@tiptap/core'
import { imageFileToDataUrl } from '@/lib/image-data'
import { keepTrailingParagraph } from '@/lib/md-commands'
import { errorText, showError } from '@/lib/notify'

/** Encodes `files` and inserts them as image blocks at `pos` (or the selection). */
export async function insertImageFiles(editor: Editor, files: File[], pos?: number): Promise<void> {
  const nodes: Array<{ type: string; attrs: Record<string, unknown> }> = []
  for (const file of files) {
    try {
      const { src } = await imageFileToDataUrl(file)
      nodes.push({ type: 'image', attrs: { src, alt: altFromName(file.name) } })
    } catch (cause) {
      showError(errorText(cause, 'Could not add the image'))
    }
  }
  if (nodes.length === 0 || editor.isDestroyed || !editor.isEditable) return
  const at = pos === undefined ? null : Math.min(pos, editor.state.doc.content.size)
  if (at === null) editor.chain().focus().insertContent(nodes).run()
  else editor.chain().focus().insertContentAt(at, nodes).run()
  keepTrailingParagraph(editor)
}

export function altFromName(name: string): string {
  const base = name.replace(/\.[A-Za-z0-9]{1,5}$/, '').trim()
  return /^(image|screenshot|clipboard|untitled)\b/i.test(base) ? '' : base.slice(0, 200)
}
