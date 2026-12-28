// Where a server's database may sit. A folder that holds a `home.org` is a workspace, which a
// sync may copy with all it holds while SQLite writes, so no database is opened in one, at any
// depth (CLAUDE.md, The folder syncs). The relay and the instance both ask it.

import { existsSync, realpathSync } from 'node:fs'
import path from 'node:path'

/** Where `folder` really sits, or will once it is made: the links of the part that is there are followed. */
function realPlaceOf(folder: string): string {
  if (existsSync(folder)) return realpathSync(folder)
  const parent = path.dirname(folder)
  return parent === folder ? folder : path.join(realPlaceOf(parent), path.basename(folder))
}

/**
 * The workspace `folder` is in: the nearest of it and the folders above it that holds a
 * `home.org`, judged where the folder really sits when a link leads to it. Undefined when
 * none does.
 */
export function workspaceHolding(folder: string): string | undefined {
  for (let at = realPlaceOf(path.resolve(folder)); ; at = path.dirname(at)) {
    if (existsSync(path.join(at, 'home.org'))) return at
    if (path.dirname(at) === at) return undefined
  }
}
