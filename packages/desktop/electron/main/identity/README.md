# identity/

Purpose: This computer's half of the person's identity (docs/plans/n1-identity.md): whether it is on in this channel, the key store that seals the keys, and the files under the app data's `identity/` folder.
Exports: `identityOn`, `chooseStore`, `systemStore`, `passphraseStore`, the reads and writes of `keystore.json`, the sealed files, `state.json` and `known.json`.
Must not import: `packages/desktop/electron/main/ipc`, `packages/desktop/electron/main/session`.
