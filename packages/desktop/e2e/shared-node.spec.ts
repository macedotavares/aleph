// The Aleph Server build's shared text (docs/plans/multiplayer-spike.md): what the window can do for it, then two
// copies of the app typing in one shared node through a relay. Runs against the Server build alone (`E2E_APP` under
// `release-server`): playwright.config.ts leaves this file out of every other run.
import { expect, test } from '@playwright/test'
import { launchWith, workspaceText } from './workspace.js'
import { editorOf } from './rows.js'
import {
  FERRY,
  PACK,
  CALL,
  CAMPING,
  showShared,
  bound,
  twoCopies,
  rowText,
  bothShow,
  selectIn,
  typeAt,
  selected,
  agree,
  indexed,
  listen,
  reporting,
} from './shared-node-support.js'

const ORG = `* Root
:PROPERTIES:
:ID: 11111111-1111-4111-8111-111111111111
:END:
`

test('the Server build window compiles WebAssembly', async () => {
  const ws = await launchWith(ORG)
  try {
    const compiled = await ws.page.evaluate(() => new WebAssembly.Module(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])) instanceof WebAssembly.Module)
    expect(compiled).toBe(true)
  } finally {
    await ws.close()
  }
})

// ---- two copies, one shared node -------------------------------------------

test.describe('two copies of Aleph Server, one shared node', () => {
  // Two launches, a relay and the copies' first open: minutes on a busy machine.
  test.describe.configure({ timeout: 240_000 })

  test('text typed in one copy appears in the other, both ways', async () => {
    const copies = await twoCopies()
    try {
      await typeAt(copies.a, FERRY, 'Book the ferry'.length, ' on Friday')
      await bothShow(copies, FERRY, 'Book the ferry on Friday')

      await typeAt(copies.b, CALL, 'Call the harbour office'.length, ' soon')
      await bothShow(copies, CALL, 'Call the harbour office soon')

      // How long one letter takes to show in the other copy, as the test sees it (CDP's round trips included).
      await selectIn(copies.a, CALL, 'Call the harbour office soon'.length)
      const started = Date.now()
      await copies.a.keyboard.type('!')
      await expect.poll(() => rowText(copies.b, CALL), { intervals: [5] }).toBe('Call the harbour office soon!')
      console.log(`[shared] one letter from A to B's screen: ${Date.now() - started} ms`)
      await agree(copies)
    } finally {
      await copies.close()
    }
  })

  test('a caret stays beside its character for text from elsewhere before it, at it and after it', async () => {
    const copies = await twoCopies()
    try {
      // B's caret between "Call the " and "harbour".
      await selectIn(copies.b, CALL, 'Call the '.length)

      await typeAt(copies.a, CALL, 0, 'Now ')
      await expect.poll(() => rowText(copies.b, CALL)).toBe('Now Call the harbour office')
      await copies.b.keyboard.type('1')
      await bothShow(copies, CALL, 'Now Call the 1harbour office')

      // Exactly at B's caret, now after the "1": the caret stays before what arrives.
      await typeAt(copies.a, CALL, 'Now Call the 1'.length, 'X')
      await expect.poll(() => rowText(copies.b, CALL)).toBe('Now Call the 1Xharbour office')
      await copies.b.keyboard.type('2')
      await bothShow(copies, CALL, 'Now Call the 12Xharbour office')

      await typeAt(copies.a, CALL, 'Now Call the 12Xharbour office'.length, ' today')
      await expect.poll(() => rowText(copies.b, CALL)).toBe('Now Call the 12Xharbour office today')
      await copies.b.keyboard.type('3')
      await bothShow(copies, CALL, 'Now Call the 123Xharbour office today')
      await agree(copies)
    } finally {
      await copies.close()
    }
  })

  test('a selected word stays selected while text arrives around it', async () => {
    const copies = await twoCopies()
    try {
      await selectIn(copies.b, FERRY, 'Book the '.length, 'Book the ferry'.length)
      expect(await selected(copies.b)).toBe('ferry')

      await typeAt(copies.a, FERRY, 0, 'Please ')
      await expect.poll(() => rowText(copies.b, FERRY)).toBe('Please Book the ferry')
      expect(await selected(copies.b)).toBe('ferry')

      // At the selection's start: what arrives stays before it.
      await typeAt(copies.a, FERRY, 'Please Book the '.length, 'big ')
      await expect.poll(() => rowText(copies.b, FERRY)).toBe('Please Book the big ferry')
      expect(await selected(copies.b)).toBe('ferry')

      await typeAt(copies.a, FERRY, 'Please Book the big ferry'.length, ' today')
      await expect.poll(() => rowText(copies.b, FERRY)).toBe('Please Book the big ferry today')
      expect(await selected(copies.b)).toBe('ferry')

      await copies.b.keyboard.type('boat')
      await bothShow(copies, FERRY, 'Please Book the big boat today')
      await agree(copies)
    } finally {
      await copies.close()
    }
  })

  test('a pill stays one pill in both copies when each types on one side of it', async () => {
    const copies = await twoCopies()
    try {
      await typeAt(copies.a, PACK, 'Pack '.length, 'the ')
      await bothShow(copies, PACK, 'Pack the [Camping list] and maps')

      await typeAt(copies.b, PACK, 'Pack the Camping list'.length, ' gear')
      await bothShow(copies, PACK, 'Pack the [Camping list] gear and maps')

      for (const page of [copies.a, copies.b]) {
        const pills = editorOf(page, PACK).locator('.inline-link')
        await expect(pills).toHaveCount(1)
        await expect(pills).toHaveAttribute('data-link-id', CAMPING)
        await expect(pills).toHaveText('Camping list')
      }
      await agree(copies)
    } finally {
      await copies.close()
    }
  })

  // D9: from a composition's start to its end, the window holds text from elsewhere and sends none of its own.
  test('a dead-key accent holds text from elsewhere until it ends, and sends nothing before', async () => {
    const copies = await twoCopies()
    try {
      await typeAt(copies.b, CALL, 'Call the harbour office'.length, ' caf')
      await bothShow(copies, CALL, 'Call the harbour office caf')
      const heard = await listen(copies.b, CALL)
      await reporting(heard, async () => {
        const ime = await copies.b.context().newCDPSession(copies.b)
        await ime.send('Input.imeSetComposition', { text: '´', selectionStart: 1, selectionEnd: 1 })
        await expect.poll(() => rowText(copies.b, CALL)).toBe('Call the harbour office caf´')

        await typeAt(copies.a, CALL, 0, 'Now ')
        await expect.poll(() => indexed(copies.b, CALL)).toBe('Now Call the harbour office caf')
        expect(await rowText(copies.b, CALL)).toBe('Call the harbour office caf´')
        expect(await rowText(copies.a, CALL)).toBe('Now Call the harbour office caf')

        await ime.send('Input.insertText', { text: 'é' })
        await bothShow(copies, CALL, 'Now Call the harbour office café')
        await agree(copies)
      })
    } finally {
      await copies.close()
    }
  })

  // A Japanese word through an input method: three steps of composition, the other copy typing between them.
  test('a composition in steps holds text from elsewhere until the word is chosen', async () => {
    const copies = await twoCopies()
    try {
      await typeAt(copies.b, FERRY, 'Book the ferry'.length, ' to ')
      await bothShow(copies, FERRY, 'Book the ferry to ')
      const heard = await listen(copies.b, FERRY)
      await reporting(heard, async () => {
        const ime = await copies.b.context().newCDPSession(copies.b)
        await ime.send('Input.imeSetComposition', { text: 'k', selectionStart: 1, selectionEnd: 1 })
        await typeAt(copies.a, FERRY, 0, 'Please ')
        await expect.poll(() => indexed(copies.b, FERRY)).toBe('Please Book the ferry to ')
        expect(await rowText(copies.b, FERRY)).toBe('Book the ferry to k')

        await ime.send('Input.imeSetComposition', { text: 'か', selectionStart: 1, selectionEnd: 1 })
        await typeAt(copies.a, FERRY, 'Please Book the '.length, 'big ')
        await expect.poll(() => indexed(copies.b, FERRY)).toBe('Please Book the big ferry to ')
        expect(await rowText(copies.b, FERRY)).toBe('Book the ferry to か')

        await ime.send('Input.imeSetComposition', { text: 'かん', selectionStart: 2, selectionEnd: 2 })
        expect(await rowText(copies.b, FERRY)).toBe('Book the ferry to かん')
        expect(await rowText(copies.a, FERRY)).toBe('Please Book the big ferry to ')

        await ime.send('Input.insertText', { text: '漢' })
        await bothShow(copies, FERRY, 'Please Book the big ferry to 漢')
        await agree(copies)
      })
    } finally {
      await copies.close()
    }
  })

  // The `@` menu remembers a place in the row: changes from elsewhere wait while it's open, and the copy's own go out.
  test('a mention picked while text arrives before it lands where it was typed', async () => {
    const copies = await twoCopies()
    try {
      await typeAt(copies.b, FERRY, 'Book the ferry'.length, ' with @Ca')
      const choice = copies.b.locator('.mention-autocomplete-item').filter({ hasText: 'Camping list' }).first()
      await choice.waitFor()
      await expect.poll(() => rowText(copies.a, FERRY)).toBe('Book the ferry with @Ca')

      await typeAt(copies.a, FERRY, 0, 'Please ')
      await expect.poll(() => indexed(copies.b, FERRY)).toBe('Please Book the ferry with @Ca')
      expect(await rowText(copies.b, FERRY)).toBe('Book the ferry with @Ca')

      await choice.click()
      await bothShow(copies, FERRY, 'Please Book the ferry with [Camping list]')
      for (const page of [copies.a, copies.b]) {
        const pills = editorOf(page, FERRY).locator('.inline-link')
        await expect(pills).toHaveCount(1)
        await expect(pills).toHaveAttribute('data-link-id', CAMPING)
      }
      await agree(copies)
    } finally {
      await copies.close()
    }
  })

  // D13: each copy's own writer puts the merged row in its own file, the pill as an Org link.
  test("the other copy's file holds the merged row within 2 s, its pill as a link", async () => {
    const copies = await twoCopies()
    try {
      await typeAt(copies.a, PACK, 'Pack '.length, 'the ')
      const typed = Date.now()
      const line = `Pack the [[id:${CAMPING}][Camping list]] and maps\n`
      await expect.poll(() => workspaceText(copies.wb.dir), { intervals: [50], timeout: 2000 }).toContain(line)
      console.log(`[shared] A's text in B's file: ${Date.now() - typed} ms after A typed`)
      expect(await indexed(copies.b, PACK)).toBe(`Pack the [[id:${CAMPING}][Camping list]] and maps`)
      await expect.poll(() => workspaceText(copies.wa.dir)).toContain(line)
      await agree(copies)
    } finally {
      await copies.close()
    }
  })

  // The closed copy keeps its document and its room (`<userData>/shared/<nodeId>.db`), and asks the relay for what it missed.
  test('a copy closed while the other types has that text in its row and its file when it opens again', async () => {
    const copies = await twoCopies()
    try {
      let launched = 0
      await copies.wb.relaunch(async () => {
        await typeAt(copies.a, FERRY, 'Book the ferry'.length, ' on Friday')
        await expect.poll(() => indexed(copies.a, FERRY)).toBe('Book the ferry on Friday')
        launched = Date.now()
      })
      await showShared(copies.b)
      await expect.poll(() => rowText(copies.b, FERRY), { intervals: [20] }).toBe('Book the ferry on Friday')
      console.log(`[shared] B's row caught up ${Date.now() - launched} ms after B was launched again`)
      await bound(copies.b)
      await expect.poll(() => workspaceText(copies.wb.dir)).toContain(' Book the ferry on Friday\n')
      console.log(`[shared] B's file caught up ${Date.now() - launched} ms after B was launched again`)

      // And the reopened copy still shares: its own text reaches the other.
      await typeAt(copies.b, FERRY, 'Book the ferry on Friday'.length, ' early')
      await bothShow(copies, FERRY, 'Book the ferry on Friday early')
      await agree(copies)
    } finally {
      await copies.close()
    }
  })

  // The relay keeps its log on disk: stopped and started again on its folder and port, it passes on what waited.
  test('text typed while the relay is down reaches the other copy once it is back', async () => {
    const copies = await twoCopies()
    try {
      await copies.relay.halt()
      await typeAt(copies.a, CALL, 'Call the harbour office'.length, ' soon')
      await expect.poll(() => indexed(copies.a, CALL)).toBe('Call the harbour office soon')
      // Long enough for A's send to fail and B's listener to lose the relay and retry.
      await copies.a.waitForTimeout(2000)
      expect(await rowText(copies.b, CALL)).toBe('Call the harbour office')

      await copies.relay.resume()
      const back = Date.now()
      await expect.poll(() => rowText(copies.b, CALL), { intervals: [20], timeout: 5000 }).toBe('Call the harbour office soon')
      console.log(`[shared] B had A's text ${Date.now() - back} ms after the relay was back`)

      await typeAt(copies.b, CALL, 'Call the harbour office soon'.length, '!')
      await bothShow(copies, CALL, 'Call the harbour office soon!')
      await agree(copies)
    } finally {
      await copies.close()
    }
  })
})
