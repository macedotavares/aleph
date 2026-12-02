// A Playwright spec is not a vitest file, so the vitest plugin reads nothing
// in it. A focused test stops the rest of its file from running all the same.

import { test } from '@playwright/test'

// seed: no-restricted-syntax
test.only('is focused', () => {})
