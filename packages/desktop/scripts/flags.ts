// The dev scripts' command-line flags: `--name value`, read the same way in
// every script that takes one.

/** The word after `--<name>` on the command line; undefined when the flag is absent. */
export function flag(name: string): string | undefined {
  const at = process.argv.indexOf(`--${name}`)
  return at === -1 ? undefined : process.argv[at + 1]
}
