# Changelog

_Every release is also on [GitHub](https://github.com/macedotavares/aleph/releases)._

## Aleph 0.1.78 · 22 December 2026

This release teaches formulas to read the rest of your outline, and lets a tag write the text of every node that has it.

[Download Aleph](https://macedotavares.github.io/aleph/download)

### What's new

- **Build a node's text from its properties.** A tag's Text can be set to Formula, and then its formula writes the text of each node with the tag: you type the start, such as "Kickoff", and the formula adds the rest from that node's properties.
- **Get a list from a formula.** A formula's result can be a list, which Aleph shows under the formula's node, and FILTER, SORT, SORTBY, UNIQUE and LET work on lists as they do in a spreadsheet.
- **Read the nodes around a node.** Formulas can read the nodes beside a node, above it, under it and linking to it, so `=SUM(SIBLINGS[Hours])` adds up the Hours property of the nodes beside the formula.
- **Find the day a node belongs to.** DAYOF gives the day in the Calendar that a node sits under.
- **Work with text in formulas.** There are 23 new text functions, among them TEXTSPLIT, which cuts a text into a list of pieces, and REGEX, which finds a pattern.
- **Give any node any property.** A node can hold a property that none of its tags defines, added from the node's menu or typed under it as `Owner:: Dana`, and search finds it like any other property.
- **Use your workspace in Emacs.** A free [Emacs package](https://github.com/macedotavares/aleph/tree/main/packages/emacs) lays a workspace out the way Aleph does, with its days, its Library and the results of your search nodes, and works without Aleph installed. One key, `C-x C-q`, turns a file back into its Org text so you can edit it, and Aleph picks up the edits.

### What's better

- **Tags in formulas.** A tag you link inside a formula shows its #, as it does everywhere else.
- **Icons and checkboxes.** A node's icon sits level with its text, and the checkboxes of yes/no properties use the accent colour.

### What's fixed

- **Cards:** a click on the empty part of a card's title opens its page and leaves no cursor behind in the card.
- **Graph:** the preview that Option opens stays open while the pointer moves onto it.
- **Files:** a node whose text starts with a space, and a property that points to a node with Org's special characters in its name, come back the same after a save and a reload. So does a month renamed in another app.
- **History:** a version's date and the line under it sit together, level with Older and Newer.
- **Tags:** a node's tags are listed in name order everywhere.
- **Search nodes:** a folded search node with no results no longer looks as if it hides nodes.
- **Properties:** a property you added by hand leaves the table as soon as you remove it.
- **Formulas:** the list of suggestions offers SIBLINGS, ANCESTORS, CHILDREN and ABOVE at the start of a formula.

### Linux

The Linux builds are about half the size, the `.deb` installs the system libraries Aleph needs, and there are new builds for ARM computers. Thank you to [@sandbranch](https://github.com/sandbranch), who made all of this in [#1](https://github.com/macedotavares/aleph/pull/1), Aleph's first outside contribution.

## Aleph 0.1.77 · 18 December 2026

This is the first version of Aleph that anyone can download. It's an early release, and version 1.0 comes after it. Aleph is a free and open-source outliner that keeps your notes as plain files in a folder on your computer.

[Download Aleph](https://macedotavares.github.io/aleph/download)

### What's new

- **Write in an outline.** Every line is a node you can nest under another. Any node can turn into a page, a tag, a property, a search node or a link.
- **Show one node in several places.** A node can sit under several parents, and you can edit it from any of them. There's only ever one node, so an edit in one place is already in all the others.
- **Tag anything.** Type # to give a node a tag. A tag has its own page with properties, a template, a colour and a parent tag, so every node with that tag gets the same properties and the same template.
- **Search by words and by meaning.** Cmd+F finds nodes despite typos and accents. Search by meaning runs on your Mac, so nothing you write leaves it.
- **Plain files you own.** Your notes are Org files in a folder. Emacs or any text editor can open them, and Aleph picks up the changes you make there without ever writing over them. If the folder is synced with iCloud, Dropbox, OneDrive or Syncthing, every computer that opens it sees the same notes.
- **A signed download that updates itself.** Aleph is signed and has been checked by Apple (notarized), so macOS opens it without a warning. It downloads new versions by itself and installs each one the next time you quit and reopen Aleph.
- **Private.** Aleph has no accounts, and I run no server that sees your notes.

Everything else Aleph does is described on the [Features page](https://macedotavares.github.io/aleph/features).

### Not here yet

- You can't publish nodes, share them or edit together with someone yet. Those come in phases 3 and 4.
- There's no import from other tools yet, and no way to export a whole workspace at once.
- Search results can't be shown as a table yet.
- The iPhone companion can read and search your workspace and add quick notes. It can't edit yet.
- Builds for Windows and Linux exist, and nobody has tested them yet. The Mac app is the one to use today.
