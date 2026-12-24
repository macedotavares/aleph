# src/

Purpose: A person's key, their devices' keys, the statements that tie them, the recovery sheet, the signed block and a change's envelope, with the checks every app and instance runs.
Exports: keys (`newSeed`, …), `Secret`, `canonicalJson`, the sheet (`wordsOf`, …), statements (`checkSigned`, …), the block (`signBlock`, `checkSignedBlock`, …), a change (`signChange`, …), approval, `timeOf`.
Must not import: `@aleph/org`, `packages/api`, `packages/desktop`.
