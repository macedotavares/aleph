// Seeded violations of the rules for suppressions: every one names its rule
// and gives its reason.

export function silenced(): void {
  // seed: @eslint-community/eslint-comments/require-description
  // eslint-disable-next-line no-console
  console.log('first')
  // seed: @eslint-community/eslint-comments/no-unlimited-disable
  // eslint-disable-next-line -- the reason is given, the rule is not named
  console.log('second')
}
