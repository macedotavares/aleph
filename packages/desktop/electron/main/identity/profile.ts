// The display name's card (docs/plans/n4-publish.md, section 4.8 and D10):
// N2's signed card of the person's key, which readers show beside the handle.
// It is kept in two places, the app data's `identity/profile.json` and the
// open workspace's `.aleph/identity/<person>/profile.json`, and the later
// card by `laterProfile` wins in both: `setName` writes a new one to each, and
// the tick (`tick.ts`) carries the later one to the place that lacks it.
//
// Either copy is believed only through `profileOf` (`documents.ts`), with the
// removals this computer knows: the file in app data can hold a card taken
// from the folder, signed by a device removed since.

import { profileNameProblems, type DeviceRemoval, type IdentityResult, type PublicKeyHex, type SignedProfile } from '@aleph/shared'
import { laterProfile, makeProfile, signProfile, timeOf } from '@aleph/identity'
import { readLocal, refuse, withDeviceKey, type Context } from './context.js'
import { profileOf } from './documents.js'
import { readJson, writeJson } from './store.js'

const PROFILE_FILE = 'profile.json'

/** A second, the step between two cards' times: `issued_at` is cut to whole seconds. */
const SECOND_MS = 1000

/** The card in app data, when it is `person`'s and `removals` don't refuse its signer; else null. */
export function readCard(dir: string, person: PublicKeyHex, removals: readonly DeviceRemoval[]): SignedProfile | null {
  return profileOf(readJson(dir, PROFILE_FILE), person, removals)
}

/** Writes `card` to app data, in place of the card there. */
export function writeCard(dir: string, card: SignedProfile): void {
  writeJson(dir, PROFILE_FILE, card)
}

/**
 * The time a new card takes: now, or one second past the latest card it
 * replaces, in app data or in the folder, when that one is as late. The new
 * card is then the later one by `laterProfile`, and the tick never brings the
 * old one back, even from a computer whose clock runs ahead.
 */
function issuedAt(ctx: Context, person: PublicKeyHex, removals: readonly DeviceRemoval[]): number {
  const here = readCard(ctx.dir, person, removals)
  const there = ctx.carrier()?.profile(person, removals) ?? null
  const before = here === null || there === null ? (here ?? there) : laterProfile(here, there)
  const after = before === null ? null : timeOf(before.profile.issued_at)
  return after === null ? ctx.clock() : Math.max(ctx.clock(), after + SECOND_MS)
}

/**
 * `identity:set-name`: signs a card with this computer's device key that
 * gives `name`, or no name for null or an empty text, and writes it to app
 * data and to the open workspace's folder. A name N2's rules refuse answers
 * `bad-name`, and nothing is written. Otherwise the refusals are
 * `withDeviceKey`'s.
 */
export async function setName(ctx: Context, name: string | null): Promise<IdentityResult> {
  // N2's makeProfile throws on an empty name, so a cleared field is a card with none.
  const given = name === null || name === '' ? undefined : name.normalize('NFC')
  if (given !== undefined && profileNameProblems(given).length > 0) return refuse('bad-name')
  const local = readLocal(ctx.dir)
  const removals = local.kind === 'identity' ? local.known.removals : []
  const at = local.kind === 'identity' ? issuedAt(ctx, local.state.person, removals) : ctx.clock()
  const signed = await withDeviceKey(ctx, (seed, signer) =>
    signProfile(makeProfile({ author: signer.statement.issuer, issuedAt: at, ...(given === undefined ? {} : { name: given }) }), seed, signer),
  )
  if (!signed.ok) return signed
  writeCard(ctx.dir, signed.value)
  ctx.carrier()?.writeProfile(signed.value, removals)
  return { ok: true }
}
