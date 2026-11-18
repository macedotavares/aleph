# Voice and words

The guide for every string Aleph shows a person: helper text, placeholders,
empty states, status lines, toasts, dialogs, errors, tooltips, the first-run
tips, and later the labels. The strings themselves are listed in
[copy-audit.md](./copy-audit.md). The voice, the glossary's main words and the
spelling were decided with Miguel on 2026-11-18, and he approved the guide the
same day. The questions still open are at the end. The rewrite that brings
the strings to this guide is planned in
[plans/copy-rewrite.md](./plans/copy-rewrite.md).

Where the `ux-writing` skill's advice or examples disagree with this guide,
this guide wins.

## Voice: calm and precise

Aleph keeps a person's notes for years. Its copy sounds like a careful
colleague: it says what happened, what it means for your notes, and what you
can do next, then stops.

1. **Precise.** Name the thing, the number and where it is.
   - Do: "Aleph can't find the workspace at ~/Notes. Find its folder, or create a new workspace."
   - Don't: "Workspace not found."
2. **Calm.** No exclamation marks, apologies, reassurance ("Don't worry") or
   celebration. A consequence Undo can't reverse is stated once, plainly.
   - Do: "Undo can't bring these back. History keeps every earlier version."
   - Don't: "Are you sure? This is permanent!"
3. **Plain.** The words a person uses about their notes. Words from the code
   stay out of the copy: block, index, snapshot, slot, render, channel, kind,
   query, ad hoc, bridge.
   - Do: "Search by meaning is getting ready: 1,200 of 4,000 nodes."
   - Don't: "Indexing: 1,200 of 4,000 blocks"
4. **Helpful.** An error or an empty state says what to do next, whenever
   there is something to do.
   - Do: "No locations yet. Turn on Record where notes are made in Settings › Locations, and each location you write in appears here."
   - Don't: "No places yet"

Aleph calls itself "Aleph". It calls the person "you". It names the operating
system by its name, with the per-platform names `src/lib/platform.ts` holds.

Two of Miguel's writing rules hold in the product as in everything else:

- **No intensifiers or sincerity words:** really, actually, just, simply,
  basically, and the rest of the list in the global CLAUDE.md's Tone of voice
  rules.
- **No antithesis:** "X, not Y", "X rather than Y", "X instead of Y", "never X,
  only Y". State the positive claim. When the contrast carries information, it
  gets a sentence of its own. Today's "Only where a note was made, never where
  it's edited." becomes "Aleph records where a note was made. Later edits leave
  it as it was."

## Words

One word per idea, and one idea per word.

| Word | Means | In use | Left out |
| --- | --- | --- | --- |
| **node** | Anything you write: a line of text, a book, a person, a day. Every node can open as a page. | "3 nodes match", "Delete this node?" | block, item, entry, row, note (as a count) |
| **place** | Where a node appears: under another node, on a page, as a property's value. One node can appear in several places. | "Porto appears in 2 places", "editing in 3 places" | row, instance, location (in this sense) |
| **line** | Only in typing instructions. | "Type ? on an empty line" | as a count of things |
| **page** | A node opened on its own, with everything under it. | "Open as a page" | screen, view (for a node) |
| **tag** | A label like #book that groups nodes and can give them properties. | "Add tag", "12 nodes carry #book" | category, type |
| **property** | A named slot a tag gives its nodes, or one you add to a single node: author, due date. | "Add property", "a required property" | field, attribute, key |
| **value** | What a property holds on one node. | "No node has this value now" | entry |
| **task** | A node with a checkbox. It's open or done. | "Done hidden", "Mark done" | completed, checked, todo |
| **location** | A spot on the Map: where you were when you wrote, or one you named. | Settings › Locations, "Your locations", #location | place (in this sense) |
| **workspace** | Your notes, kept as a folder on disk. | "Open existing workspace" | vault, database, graph (as the container) |
| **folder, file** | Only when the disk matters: opening a workspace, Finder, Emacs, edits made outside Aleph. | "Aleph reloaded home.org: it changed outside Aleph." | |
| **History, version** | Earlier states of your notes, kept by Aleph. | "Restore this version" | commit, bundle, snapshot |
| **Trash** | Where deleted nodes wait, capitalised as macOS writes it. | "Move to Trash", "in the Trash" | bin |
| **Delete** | Moves a node to the Trash, with whatever only it holds. Undo brings it back. | "Delete #book?" | erase, destroy |
| **Remove** | Takes a node out of one place; it stays wherever else it appears. Also takes a tag or a value off a node. | "Remove from this page" | unlink, detach |
| **Delete permanently, Empty Trash** | The only actions Undo can't reverse. | "Empty Trash" | purge |
| **search by meaning** | Finding nodes by what they're about. | "Search by meaning is getting ready" | semantic, embedding, vector, index |
| **search node** | A node that lists every node matching its search, and keeps the list current. | "Type ? to make a search node" | query, saved search, smart list |
| **Graph** | The Graph view only. | "Show in Graph" | graph (for your notes as a whole) |

## Mechanics

- **British spelling:** colour, neighbourhood, metre, favourite, organise.
- **Sentence case** everywhere, labels included.
- **Full stops** end the sentences of helper text, dialog bodies, errors and
  empty states. Placeholders, headings, labels, phrase tooltips and one-phrase
  toasts ("Link copied") take none.
- **Typographic marks:** ’ for apostrophes, “ ” for quotes, … for an ellipsis,
  – for ranges. Today the copy mixes ' and ’ about evenly.
- **An ellipsis** ends a placeholder that invites typing ("Search nodes…"), an
  action that asks something before it acts ("Move to…"), and a status still in
  progress ("Reading the page…").
- **Numbers** are digits with thousands separators: "1,200 nodes". Plurals
  agree: "1 node", "2 nodes". Units take a space: "1.2 MB", "about 50 metres".
- **Keys** as each system writes them: ⌘K and ⌥Enter on the Mac, Ctrl+K
  elsewhere. `formatKeys` already does this.
- **Dates** as the Calendar writes them: "Friday, 25 September", with the year
  only outside this one.

## Patterns

What each kind of string says, in this order.

- **Placeholder:** what to type, in a few words, ending in …: "Search nodes…"
- **Helper text** (a setting's description): what the setting does to your
  notes. Anything that leaves your Mac gets a sentence of its own, naming where
  it goes.
- **Empty state:** what would be here, then how to get it. One or two sentences.
- **Status:** what Aleph is doing, with a count when it has one, ending in …
- **Toast:** what just happened, short, in the past tense: "Link copied". A
  failure says what didn't happen, then why, when Aleph knows.
- **Error:** what failed. Why, when known. What to do next.
- **Dialog:** the title is the action as a question: "Delete #book?" The body
  says what changes, with counts, and what Undo can and can't bring back. The
  buttons name the action: "Delete tag", "Move to Trash". "OK" and "Yes" are
  left out.
- **Tooltip:** a phrase naming the action, or one sentence explaining a state.
- **First-run tip:** one instruction per tip, with its keys, in the order a
  person meets them.

## The Location rename

"Place" now means where a node appears, so the Map's word becomes
"location". The copy pass rewrites the Map's and Settings' strings with it.
These follow in the label pass:

- Settings › Places becomes Settings › Locations. "Your places", "Add to my
  places" and the Map's "Search places" become "Your locations", "Add to my
  locations" and "Search locations".
- Aleph finds the #place tag it makes by its role (CLAUDE.md, rule 12), so the
  name it's first made with can become #location for new workspaces. An
  existing workspace keeps its #place tag until its owner renames it, and the
  Map works under either name.
- The spec and the Places plan use "place" in the Map's sense. They change in
  the commit that renames the labels.
- "Your location" (where the Mac is now) and "your locations" (the ones you
  named) sit side by side in Settings. The rewrite keeps "where you are" for
  the first.

## Open

- **clone:** a node shown in several places. The copy can avoid the word
  ("appears in 3 places"). The label "Paste as clones" can't. Decide with the
  label pass.
- **orphan:** the Library's filter for nodes nothing names. A plainer name
  could replace it.
- **trail:** the Connect tool's kept path between two nodes. A feature name to
  keep, explained where a trail is made, or to rename.
