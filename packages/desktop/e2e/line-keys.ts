// The keys that move the caret to a line's ends. Home and End leave a text caret where it is in Chromium on a
// Mac (they scroll), so there the line's ends are Cmd+Left and Cmd+Right (docs/testing.md).

const onTheMac = process.platform === 'darwin'

/** Moves the caret to the start of its line. */
export const lineStartKey = onTheMac ? 'Meta+ArrowLeft' : 'Home'

/** Moves the caret to the end of its line. */
export const lineEndKey = onTheMac ? 'Meta+ArrowRight' : 'End'

/** Selects from the caret to the start of its line. */
export const selectToLineStartKey = onTheMac ? 'Shift+Meta+ArrowLeft' : 'Shift+Home'

/** Selects from the caret to the end of its line. */
export const selectToLineEndKey = onTheMac ? 'Shift+Meta+ArrowRight' : 'Shift+End'
