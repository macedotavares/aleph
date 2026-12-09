/** Where a block's new text came from: a write of this app's, a reload from the file (LR1), another device (EA13b). */
export type OutsideSource = 'window' | 'file' | 'device'
/** What an editor hears: the block's text, where from, and what the editor showed when the read went. */
export interface OutsideText { text: string; source: OutsideSource; seen: string }
export const OUTSIDE_TEXT_EVENT = 'aleph:outside-text'
export type OutsideAction = 'agree' | 'skip' | 'keep-copy' | 'take'

/**
 * What an editor does with its block's text from the index
 * (docs/plans/open-editors-take-their-text.md). All texts as the editor
 * draws them. In order: an editor already showing it agrees; one busy, or
 * whose text moved since the read went, keeps its typing (another device's
 * text kept as a copy beside it); this app's write of what the editor's own
 * last save stored is its own form of the typing, left until it is left;
 * anything else it takes. `kept`, where the index keeps another form of what
 * the editor shows (a formula's stored text, FX2): the editor's text and the
 * block's in that form, which agree when they are one.
 */
export function outsideTextAction(s: {
  dom: string; seen: string; text: string; lastStored: string | null; busy: boolean; source: OutsideSource; kept?: { dom: string; text: string }
}): OutsideAction {
  if (s.dom === s.text || (s.kept !== undefined && s.kept.dom === s.kept.text)) return 'agree'
  if (s.busy || s.dom !== s.seen) return s.source === 'device' ? 'keep-copy' : 'skip'
  if (s.source === 'window' && s.text === s.lastStored) return 'skip'
  return 'take'
}
