/** Editors that hold text outside the page (an open grid cell) register a commit here. */
const commits = new Set<() => void>()

export function onCommitOpenEdits(commit: () => void): () => void {
  commits.add(commit)
  return () => {
    commits.delete(commit)
  }
}

/** Moves every open edit into its page, synchronously, so a flush that follows saves it. */
export function commitOpenEdits(): void {
  for (const commit of [...commits]) commit()
}
