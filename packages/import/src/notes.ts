// What an import changes or leaves behind, gathered as it goes: how many of
// each kind, and the first few by name.

import type { ImportNote, ImportNoteKind } from '@aleph/shared'

const EXAMPLES = 5

export class ImportNotes {
  private readonly byKind = new Map<ImportNoteKind, ImportNote>()

  add(kind: ImportNoteKind, example: string, count = 1): void {
    const note = this.byKind.get(kind) ?? { kind, count: 0, examples: [] }
    note.count += count
    if (example !== '' && note.examples.length < EXAMPLES && !note.examples.includes(example)) note.examples.push(example)
    this.byKind.set(kind, note)
  }

  list(): ImportNote[] {
    return [...this.byKind.values()]
  }
}
