import { useMemo, type HTMLAttributes } from 'react'
import { renderLinksHTML } from '../lib/render-links.js'

// A node's stored text drawn read only, outside an editor: its links,
// tags and formatting as the reading surfaces draw them (`renderLinksHTML`,
// which escapes every text and attribute). The one place stored text reaches
// the page as markup outside an editor or a pill: a view's group head, and a
// built row at rest (backlog #31).

type StoredTextProps = { content: string; keepLine?: boolean } & Omit<HTMLAttributes<HTMLSpanElement>, 'children' | 'dangerouslySetInnerHTML'>

/** `content` drawn in a span; an empty text keeps its line (`keepLine`). */
export function StoredText({ content, keepLine = false, ...props }: StoredTextProps) {
  const html = useMemo(() => ({ __html: renderLinksHTML(content) || (keepLine ? '&nbsp;' : '') }), [content, keepLine])
  return <span {...props} dangerouslySetInnerHTML={html} />
}
