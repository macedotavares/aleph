# unlock/

Purpose: The pages' one script, which opens a private link in the reader's browser, with no Node in it, and draws the node with the pages' templates.
Exports: `openLink`, `stateView`, `releaseView`, `show`; `index.ts` is the script, which `assets-build.ts` builds.
Must not import: `packages/api/src/db`, `packages/api/src/routers`, `packages/api/src/services`, `packages/desktop`.
