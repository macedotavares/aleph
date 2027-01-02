// Nodes' and people's names inside a sentence (docs/voice-and-words.md): a
// name can run to pages, so a line that holds one cuts it. Where a name
// stands on a line of its own, its CSS cuts it to the room there is instead.

/** The longest a node's name runs inside a sentence, in characters (backlog #2185). */
const LONGEST_IN_A_SENTENCE = 60
/** The longest each name runs in a list of them (backlog #1784). */
const LONGEST_IN_A_LIST = 24

/** `name` as a sentence holds it: past `longest` characters it is cut, with … after it. */
export function cutName(name: string, longest = LONGEST_IN_A_SENTENCE): string {
  const characters = Array.from(name)
  return characters.length > longest ? `${characters.slice(0, longest).join('').trimEnd()}…` : name
}

/** Up to three names, "and" before the last; past three, two and a count of the others. */
export function namesInWords(names: readonly string[]): string {
  const shown = names.map((name) => cutName(name, LONGEST_IN_A_LIST))
  if (shown.length <= 1) return shown[0] ?? ''
  if (shown.length > 3) return `${shown.slice(0, 2).join(', ')} and ${String(shown.length - 2)} more`
  return `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1] ?? ''}`
}

/** What a disc holds of a name: its first letter as a capital, a handle's `@` left out; "?" where there is none. */
export function initialOf(name: string): string {
  const [first] = Array.from(name.trim().replace(/^@/, ''))
  return first === undefined ? '?' : first.toLocaleUpperCase()
}
