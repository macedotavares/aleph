# src/

Purpose: Reads another app's export (Tana Intermediate Format 2.1, in `tana/`) as rows, days, tags and properties, and writes them into a workspace's org text. Pure functions over texts, with no file or database.
Exports: `importTana`, `mediaAddresses`, `readTanaDates`, `writeImport` and the `TanaSource` and `TanaImportOptions` types.
Must not import: none.
