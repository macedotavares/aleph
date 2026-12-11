# A text typed again while a take lands (backlog #110)

## The bug

When this computer and another both change a row's text before either hears
the other, the take that brings the other's edit keeps both texts: the later
edit stands in the row and the earlier goes beside it as a copy
(`WorkspaceDocument.lostTexts`, `keepLost`). Loro's merge keeps whichever edit
it orders last, so when this computer's edit is the later, the tail writes it
back over the merge.

A large take lands in steps (EA15b part 7): the part that writes the row puts
the other device's text in the index, and the tail settles the lost texts
seconds later. A text typed in the row between the two is the latest edit of
all, but the tail wrote this computer's earlier text back over it, and kept the
typing as a copy credited to the other device.

## The fix

Each lost text a landing's part reports keeps the text the part left in the row
(`LostText.theirs`), read right after the part's apply. The tail restores this
computer's text only while the row still holds that text. A row typed over
since keeps the typing, and this computer's earlier text goes beside it as a
copy, with the note it gets when the other device's edit is the later.

A one-pass take settles its lost texts in the same transaction as its apply, so
nothing can be typed between them: its lost texts leave `theirs` unset and
behave as before, and so do the rejoin's (`besideRejoin`), which hold no part's
text.

## States and motion

None new: the row shows the typing, which it already showed, and the copy
lands beside it as every lost text's copy does.

## Tests

`electron/main/document/devices-lost-text.test.ts`: two computers with fixed
Loro peers, so the other's edit wins the merge; this computer's edit is the
later; the landing runs a unit at a time up to the part that writes the row; the
row is typed in; the landing ends. The typing stands on both computers, this
computer's earlier text is kept once as a copy. It fails before the fix (the
row reads this computer's earlier text). The document folder's tests and the
seeded walks (`DEVICES_SEEDS=6`) hold the rest.
