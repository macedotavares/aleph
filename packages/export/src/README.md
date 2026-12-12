# src/

Purpose: Writes a node's rows as Markdown or Word: one reading of a plain tree of rows (headings by depth, paragraphs, tasks, code, quotes, figures), then one writer a format. A pure function over the tree, with no file, database or dialog.
Exports: `readDocument`, `toMarkdown`, `toDocx` and the `ExportNode`, `ExportRow`, `InlineRun` and `ExportDocument` types.
Must not import: `packages/desktop`, `packages/api`, `packages/site`, `packages/org`, `@aleph/embeddings`.
