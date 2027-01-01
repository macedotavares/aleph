# src/

Purpose: The relay of shared nodes: it numbers and stores sealed records and control documents for each room, passes presence on, and checks who may write, alone or attached to an instance at `/v1/relay`.
Exports: `answerBackUps`, `askForBackUp`, `copyDatabase`, `copyOf`, `attachRelay`, `RELAY_PATH`, `openRelayStore`, `RelayStore`, `readStandalone`, `relayConfigOf`, `relayAddressOf`, `RelayConfig`, `RelayInstance`, `workspaceHolding`.
Must not import: `@aleph/embeddings`, `@aleph/export`, `@aleph/org`, `packages/api`, `packages/desktop`.
