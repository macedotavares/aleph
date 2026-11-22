# Copy review

Each file here is one section of the copy rewrite
([plans/copy-rewrite.md](../plans/copy-rewrite.md)), for you to read and
answer. A row is one string Aleph shows a person: where it shows, its kind,
its words today (Current), the words proposed for it (Proposed), and why.
The proposals follow [voice-and-words.md](../voice-and-words.md).

- [01-welcome-and-first-run.csv](01-welcome-and-first-run.csv): the Welcome
  screen, opening and switching workspaces, and the first-run tips. Never
  answered: at your word of 2026-11-21 this pass goes without review, and
  section 1 was applied on 2026-11-22 from new proposals, kept in the
  audit's Proposed column ([copy-audit.md](../copy-audit.md)). The file
  stays as the first draft.

## What to fill in

The last three columns are yours. Leave every other cell as it is.

- **Decision:** `ok` takes the proposed words. `edit` takes your words, from
  Your wording. `?` means you have a question, or want another try. Leave it
  empty for a row you haven’t read yet.
- **Your wording:** with `edit`, the words you want. Keep every part in curly
  brackets, such as `{path}`, as Current has it: the app fills those in.
- **Your note:** anything you want to say about the row. A Why that starts
  with “Question:” asks you something; answer it here.

In the first-run tips, `~…~` marks a key or a label Aleph shows in code
type, and `[[id:…][…]]` is a link. A line break inside a cell separates the
cases of one message.

## Which apps keep the file intact

- **VS Code** with the free Edit CSV extension saves the same file
  untouched.
- **Numbers** opens it. Save it back with File › Export To › CSV, with Text
  Encoding set to Unicode (UTF-8), over the same file.
- **Excel** saves it back with File › Save As, format “CSV UTF-8 (Comma
  delimited)”. Excel’s plain “CSV” format turns curly quotes, dashes and
  accented letters into question marks.

## Before anything reaches the app

Nothing changes in Aleph until you’ve answered and the session has checked
the file with `scripts/copy-review.cjs check`. The check reads the file
however your app saved it, lists what you decided, and stops on every cell
outside your three columns that changed, naming each one.
