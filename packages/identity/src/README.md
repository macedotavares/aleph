# src/

Purpose: A person's key, their devices' keys, the statements that tie them, the recovery sheet, the signed block, a change's envelope and the profile card, with the checks every app and instance runs.
Exports: keys, `Secret`, `canonicalJson`, the sheet, statements (`checkSigned`, …), `checkActsFor`, the block (`signBlock`, …), a change (`signChange`, …), the card (`signProfile`, `laterProfile`, …), approval, `timeOf`, `vectorProblems`.
Must not import: `@aleph/org`, `packages/api`, `packages/desktop`.
