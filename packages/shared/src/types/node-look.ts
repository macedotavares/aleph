// A node's look (docs/plans/page-icons-and-covers.md): an emoji drawn before
// its name, `:ICON:`, and a picture across its page's top, `:COVER:`, a file
// link into the workspace's `assets/` that Emacs follows with `C-c C-o`.
// Each is kept in the node's drawer and written only when set; neither is
// part of the name, so the name sorts and is found without it.

/** A node's cover: the picture's path in the folder, `assets/NAME`. */
export interface NodeCover {
  path: string
}

/** `:ICON:`'s value read back: the emoji as written, or null for none. */
export function parseNodeIcon(text: string | null | undefined): string | null {
  const icon = (text ?? '').trim()
  return icon === '' ? null : icon
}

/** `:COVER:`'s value: a link to its file, with no label. */
export function formatCoverLink(path: string): string {
  return `[[file:${path}]]`
}

/**
 * `:COVER:` read back: the path its file link names (`[[file:PATH]]`, with
 * or without a label), or a path written bare by hand, with or without
 * `file:`. Null for none, and for a link to anything but a file.
 */
export function parseCoverLink(text: string | null | undefined): string | null {
  const value = (text ?? '').trim()
  const link = /^\[\[file:([^\]]+)\](?:\[[^\]]*\])?\]$/u.exec(value)
  if (link !== null) return orNull(link[1])
  if (value.startsWith('[[')) return null
  return orNull(value.startsWith('file:') ? value.slice('file:'.length) : value)
}

const orNull = (text: string | undefined): string | null => {
  const t = (text ?? '').trim()
  return t === '' ? null : t
}
