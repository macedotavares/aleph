// Seeded violation of the rule that a block disable is closed again. It has a
// file of its own, since the disable it holds reaches to the end of the file.

// seed: @eslint-community/eslint-comments/disable-enable-pair
/* eslint-disable no-console -- seeded, and never closed */
export function loud(): void {
  console.log('seeded')
}
