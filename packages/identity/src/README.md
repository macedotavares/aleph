# src/

Purpose: A person's key, their devices' keys, the statements that tie them, the recovery sheet and the signed block, with the checks every app and instance runs.
Exports: keys (`newSeed`, …), `Secret`, `canonicalJson`, the sheet (`wordsOf`, …), statements (`checkSigned`, `makePublishGrant`, …), the block (`publishedBlock`, `fingerprintOf`, `signBlock`, `checkSignedBlock`), approval, `timeOf`.
Must not import: `@aleph/org`, `packages/api`, `packages/desktop`.
