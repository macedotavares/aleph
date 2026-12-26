# Aleph for Emacs

Read an Aleph workspace in Emacs the way Aleph shows it. Your notes are Org files in a folder, so any Emacs opens them already. This package adds what the app draws around them: the sections, a page for each day, the Library by tag, the results of your saved searches, and the notes that link to the one you're reading.

You don't need Aleph installed. If the app disappeared tomorrow, this package and your folder would be enough to keep reading.

It never writes to your workspace. Files open read-only, and everything it adds is drawn inside Emacs.

## Set it up

You need Emacs 29.1 or later. Nothing else has to be installed. The tests pass on a Mac and on Linux, and nobody has tried it on Windows yet.

1. Get `aleph.el`: clone this repository, or download the file on its own.
2. Add these lines to your `init.el`, with the folder that holds the file:

   ```elisp
   (add-to-list 'load-path "~/aleph/packages/emacs")
   (require 'aleph)
   (aleph-mode 1)
   ```

3. Restart Emacs, run `M-x aleph-choose-workspace` and pick your workspace folder. It's the one that holds `home.org`.

After that, any file you open from a workspace gets the same treatment. If Aleph is installed, `M-x aleph-open-workspace` opens the workspace the app has open.

## Find your way around

These keys work while you read. On a Mac, the app's own shortcuts work as well (⌘1, ⌘2, ⌘5 to ⌘8, and ⇧⌘1 for today).

| Key | What it does |
| --- | --- |
| `t` | Opens today, or the last day that has a page |
| `1` | Opens the Calendar |
| `2` | Opens the Notebook |
| `5` | Opens the Library |
| `6`, `7`, `8` | Open Tags, Properties and the Trash |
| `f` | Finds a node anywhere in the workspace |
| `RET`, or a click on a link | Opens a node as a page |
| `TAB`, or a click on a bullet | Folds or unfolds a row |
| `r` | Lists the nodes that link to this one |
| `b` or `q`, and `w` | Go back, and forward |
| `n`, `p` | Move to the next and previous row |
| `g` | Reads the files again |
| `s` | Shows or hides the sidebar |
| `C-x C-q` | Shows the file as it's written and lets you edit it. The same keys take you back |

If you edit while Aleph is open, save one place at a time: Aleph reads your edits back, and Emacs reloads the file when Aleph saves.

A node you share with other people has a file of its own in the folder's `shared/`. Open it from any row that links to it, or find it with `f`. Its page says "Shared" at the top.

## What it can't do

- The Graph, the Map, cards and formulas' live results belong to the app.
- Saved searches run by tag, field, task, kind, link, part of and recent time. A search that uses anything else, such as search by meaning, says so on its page. It never shows you part of an answer as if it were the whole.

## Change it

`test/run.sh` runs the tests in about 15 seconds. They need `emacs`, `emacsclient` and `python3`, on a Mac or Linux. One part checks what's read from the files, and the others press real keys and mouse buttons in a hidden Emacs, on an invented workspace. To run them with your own settings, set `ALEPH_EMACS_INIT` to the folder that holds your `init.el`.
