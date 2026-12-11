# Voice and words

The guide for every string Aleph shows a person: helper text, placeholders,
empty states, status lines, toasts, dialogs, errors, tooltips, the first-run
tips, and later the labels. The strings themselves are listed in
[copy-audit.md](./copy-audit.md). The voice, the glossary's main words and the
spelling were decided with Miguel on 2026-11-18, and he approved the guide the
same day. The family words (parent, child, sibling, grandparent, ancestor,
descendant) joined the Words on 2026-11-24, at his word. The questions still open are at the end. The rewrite that brings
the strings to this guide is planned in
[plans/copy-rewrite.md](./plans/copy-rewrite.md).

Every string is written with the UX copy skill, `ux-writing`
(`~/.claude/skills/ux-writing` on the Mac), with this guide beside it
(Miguel's word, 2026-12-06). Where the skill's advice or examples disagree
with this guide, this guide wins. The cloud's container has no copy of the
skill: a cloud session that needs a string hands it to a session on the Mac,
on the board, and drafts none.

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
| **parent** | The node another node sits under, one level up. A node at the top of a page has the page's node as its parent. A node in several places has a parent in each. | "Fill from the parent" | row above, container, owner |
| **child, children** | A node that sits under another, one level down. | "has children", a tag's Children setting | sub-item, subnode, nested row |
| **sibling** | A node with the same parent, before or after it. | "the sibling above" | neighbour, peer |
| **grandparent** | The parent's parent. | "Shift+Tab moves it under its grandparent" | |
| **ancestor, descendant** | Every node above a node, up to the top of its page; every node under it, at any depth. | "ancestor of", "descendant of" (a search's conditions) | |
| **tag** | A label like #book that groups nodes and can give them properties. | "Add tag", "12 nodes carry #book" | category, type |
| **property** | A named slot a tag gives its nodes, or one you add to a single node: author, due date. | "Add property", "a required property" | field, attribute, key |
| **value** | What a property holds on one node. | "No node has this value now" | entry |
| **task** | A node with a checkbox. It's open or done. | "Done hidden", "Mark done" | completed, checked, todo |
| **location** | A spot on the Map: where you were when you wrote, or one you named. | Settings › Locations, "Your locations", #location | place (in this sense) |
| **workspace** | Your notes, kept as a folder on disk. | "Open existing workspace" | vault, database, graph (as the container) |
| **folder, file** | Only when the disk matters: opening a workspace, Finder, Emacs, edits made outside Aleph. | "Aleph reloaded home.org: it changed outside Aleph." | |
| **change** | What one device did to your notes, counted while another takes it in as a workspace opens (EA15d). | "Reading your other devices’ changes: 3,100 of 18,400 changes…" | edit (as a count), operation, update |
| **History, version** | Earlier states of your notes, kept by Aleph. | "Restore this version" | commit, bundle, snapshot |
| **Trash** | Where deleted nodes wait, capitalised as macOS writes it. | "Move to Trash", "in the Trash" | bin |
| **Delete** | Moves a node to the Trash, with whatever only it holds. Undo brings it back. | "Delete #book?" | erase, destroy |
| **Remove** | Takes a node out of one place; it stays wherever else it appears. Also takes a tag or a value off a node. | "Remove from this page" | unlink, detach |
| **Delete permanently, Empty Trash** | The only actions Undo can't reverse. | "Empty Trash" | purge |
| **search by meaning** | Finding nodes by what they're about. | "Search by meaning is getting ready" | semantic, embedding, vector, index |
| **search node** | A node that lists every node matching its search, and keeps the list current. | "Type ? to make a search node" | query, saved search, smart list |
| **formula** | A node whose text works out a value from numbers and other nodes, written with = first: Total =SUM(ABOVE). | "Type = on an empty line to make a formula" | expression, calculation, function (for the node) |
| **formula in a sentence** | A formula inside a node's text, between {= and }. The text shows its value; the file holds the formula. | "A sentence can hold a formula between {= and }" | inline formula, embedded formula, field |
| **set by a formula** | A property whose value one formula on the property works out for each node that has it. Shown read only, never written to the node. | "Set by a formula", "Total is set by a formula, so it can’t be written." | computed, calculated field, derived |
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
  On a formula's surface (its result, the picker's values and counts) numbers follow the workspace's
  marks, grouped in threes by a narrow no-break space: "1 200 nodes · 43,55" with a comma mark, so the
  comma means one thing.
- **Keys** as each system writes them: ⌘K and ⌥Enter on the Mac, Ctrl+K
  and Alt+Enter elsewhere. Shift is ⇧ on every system, standard and short:
  ⇧⌘2 on the Mac, Ctrl+⇧2 elsewhere (your word, 2026-12-01). `formatKeys`
  does this. Text written into the workspace's files, the first-run tips,
  reaches every computer the workspace is on, so it names both, the Mac's
  first: ~⌘K~ / ~Ctrl+K~, ~⌘⇧2~ / ~Ctrl+⇧2~.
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
  A status you can stop carries `Cancel` with its keys. Stopped, it says what it
  is doing about it ("Putting everything back…"), then, as a toast, that
  nothing changed ("Cancelled. Nothing changed.").
- **Toast:** what just happened, short, in the past tense: "Link copied". A
  failure says what didn't happen, then why, when Aleph knows.
- **Error:** what failed. Why, when known. What to do next.
- **Dialog:** the title is the action as a question: "Delete #book?" The body
  says what changes, with counts, and what Undo can and can't bring back. The
  buttons name the action: "Delete tag", "Move to Trash". "OK" and "Yes" are
  left out.
- **Formula error:** the error's token first (`#REF!`, kept as spreadsheets write it), then one sentence of
  plain words saying what the formula does or reads that fails, and what to do when there is something to do:
  "A node this formula links to is in the Trash. Bring it back, or link another." A function is SUM or IF,
  a part of a formula. A value still being worked out is "Calculating…".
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

## The website

The project's site ([plans/website.md](./plans/website.md)) takes its words
from the CMS node in the workspace. Claude drafts them to this section, and
Miguel rewrites and approves them in Aleph. Everything above holds: the
voice, the words, the mechanics. Miguel's brief for the site adds to it.

- **Friendly, candid, no hype.** Write as a person who made something and
  says what it is. No forced excitement, no jokes, no cute asides. Say plainly
  what is missing.
  - Do: "Aleph runs on the Mac. Windows and Linux builds exist, and nobody
    has tested them yet."
  - Don't: "Coming soon to every platform!"
- **True today, or dated.** A claim about Aleph describes what the code
  does now. Anything planned names its phase: "Publishing comes in phase 3."
  A row in a comparison that Aleph lacks reads "Not yet", with the phase.
- **Who speaks.** The maker's story ("How it's made", "Get involved") is
  Miguel's, in the first person: "I". Every other page names Aleph and
  speaks to the reader as "you". "We" is left out: one person makes Aleph.
- **Front-load.** A page's description, a section's first row and a
  paragraph's first sentence each carry the point. A reader who stops there
  has the gist.
- **One idea per sentence, two to four sentences per paragraph.** A row in
  the CMS is a paragraph. A list is a row's children.
- **Show with an example.** A concrete case carries a claim.
  - Do: "Type #book on a line, and it gains Author and Year."
  - Don't: "Flexible metadata for every note."
- **Headings in sentence case**, short, and readable on their own: a reader
  scanning the headings alone should follow the page.
- **Numbers** are Org macros from the facts the export reads
  (`{{{commits}}}`), never typed by hand, and a page that states one says
  when it was counted.
- **Links** are named by where they go ("the code on GitHub", "Try Aleph").
  "Click here" and "this link" are left out. Another tool is named by its own
  name, linked to its own site, the first time each page names it.
- **Other tools.** The glossary's words hold, and "competitor" is left out.
  A comparison says what each tool does, read from its own site on a stated
  date, with the rows where others do more kept in.
- **No private names.** No person, client or company from the workspace
  appears on the site. Examples use invented names, or books and authors in
  the public domain.

## Open

- **clone:** a node shown in several places. The copy can avoid the word
  ("appears in 3 places"). The label "Paste as clones" can't. Decide with the
  label pass.
- **orphan:** the Library's filter for nodes nothing names. A plainer name
  could replace it.
- **trail:** the Connect tool's kept path between two nodes. A feature name to
  keep, explained where a trail is made, or to rename.
