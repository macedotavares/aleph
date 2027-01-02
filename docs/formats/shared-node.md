# The shared node

What a shared node is on the wire: its keys, the documents its room's control log
holds, the roster those documents leave, the sealed box that carries a content key to
each member, the sealed record that carries Loro's bytes, the request to join by an
invitation, the invitation left in a person's inbox, the wrap that carries the node's
own key to its owner's computers, and a device's hello to a relay. It is written so that someone can build a
second implementation from this text, together with [identity.md](identity.md), which
holds the keys, the statements, the removals and the signing rule, and
[signed-block.md](signed-block.md), which holds the canonical form and a change's
envelope.

The first implementation is `packages/identity` (`box.ts`, `shared-node.ts`, `roster.ts`,
`node-link.ts`, `sealed-change.ts`, `inbox.ts`), which this document calls the reference code. The types are in
`packages/shared/src/types/shared-node.ts`, `types/relay.ts` and `types/inbox.ts`, and the shape checks
that need no key are in `packages/shared/src/relay-format.ts` and `inbox-format.ts`, with the cutting of a long
message in `relay-parts.ts`. The relay that carries
a room is `packages/relay`. The plan that made these choices is
`docs/plans/shared-node.md`, whose decisions are cited here as D20 to D33. Three parts
came with the first stage of the network (`docs/plans/network-1-people.md`, What it
taught, items 1, 2 and 11, and step 1a.2): the numbers of the node's key, the accept
and `caught-up`. The invitation in an inbox is the design of `docs/plans/network.md`,
section 4.

Every example here is invented and comes from the test vectors, so its keys and
signatures are real.

## The keys

| Key                               | What it is                                                                                                                       | Who holds it                                                                                                                                                                    |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The node's key                    | An ed25519 key pair made when a node is first shared (D22). Its public half, as 64 lowercase hex characters, is the room's name. | The owner, the person who shared the node (D23): the computer that shared it, and each computer of the owner's that opened an owner wrap (The node's key for its owner, below). |
| A person's key and a device's key | The keys of [identity.md](identity.md).                                                                                          | Each person and each computer.                                                                                                                                                  |
| A content key                     | 32 random bytes, one for each epoch. Epoch 0 starts with the room, and each epoch document starts the next (D27).                | Every member, through a wrap of it for their person key and for each of their devices (D25).                                                                                    |
| An invitation's key               | 32 random bytes, drawn for one invitation left in an inbox. It seals what that invitation says and nothing else.                 | The person the invitation is for, through a wrap of it for their person key and for each of their devices the sender knew of (An invitation in an inbox, below).                |

A wrap is made for a person's or a device's ed25519 key, converted to an X25519 key, so
no key of a new kind is needed.

- **The X25519 public key of an ed25519 public key** is the Montgomery coordinate
  u = (1 + y) / (1 − y) mod p, with p = 2^255 − 19, where y is the Edwards coordinate
  the key writes: its 32 bytes read as a little-endian number with the top bit
  cleared (RFC 7748, section 4.1). The reference code refuses a key whose y is not
  below p, a key that is no point of the curve (RFC 8032, section 5.1.3), and the
  point whose y is 1. A key made from a seed always converts. u is written as 32
  little-endian bytes.
- **The X25519 secret of a seed** is the first 32 bytes of the SHA-512 of the seed,
  clamped as RFC 7748 clamps a scalar: the lowest three bits of byte 0 cleared, the top
  bit of byte 31 cleared and its second bit set. It is the scalar the seed's ed25519
  key is made from, so its X25519 public key is the conversion above.

Bea's key `1afea65b…cbf4` converts to the X25519 key
`9a36d34978beac6d148aa23efc839b760366030815bac332677120011f2f7775`.

## The seal

Everything sealed here is AES-256-GCM with a 12-byte nonce, a 16-byte tag and no
additional data, written as the nonce, then the ciphertext, then the tag. A key is
never used twice with one nonce: a wrap's key is used once, so is an invitation's key,
and a record's key belongs to one device, which draws its nonce at random.

### A wrap of a content key (D25)

1. Draw a one-time X25519 key pair.
2. Work out the X25519 secret it shares with the recipient's X25519 key (the
   conversion of the recipient's ed25519 key).
3. The wrap's key is HKDF-SHA256 of that shared secret, with the salt the one-time
   public key (32 bytes) followed by the recipient's X25519 key (32 bytes), the info
   the UTF-8 of `aleph-wrap-v1`, and a length of 32 bytes.
4. Seal the content key under it with a random nonce.

The box is the one-time public key (32 bytes) followed by the seal, so a box of a
content key is 32 + 12 + 32 + 16 = 92 bytes. Whoever holds the recipient's seed opens
it: the seed's X25519 secret and the box's first 32 bytes give the same shared secret.
A shared secret of all zeros, which only a key of small order gives, is refused.

### A record and a presence update (D21)

The key a device seals under in one room and epoch is HKDF-SHA256 of the epoch's
content key, with the salt the room's 32 bytes (its name read as hex), the info the
UTF-8 of `aleph-seal-v1` followed by the device's 32-byte public key, and a length of 32
bytes. The device draws a random nonce for each seal. A record re-signed by another
device no longer opens, because the reader opens it under the key of the device that
signed the envelope. A presence update (D18) is sealed the same way, and the relay
names its device from the hello of the connection it came on.

## The room's control log

A room's control log holds ten kinds of document, numbered by the relay in the order it
stored them. Six are statements of the node's key, with
`{ v, purpose, issuer, seq, …, issued_at, sig }`, where `issuer` is the node's key, `seq`
the number that key gave the statement (The numbers of the node's key, below) and `sig`
its signature, under the signing rule of [identity.md](identity.md), of every field but
`sig`. Four are signed by a person's device, as `{ <body>, sig, signer }`, where `signer`
is the device's proof and the body names the room.

| Document       | Purpose          | Signed by                                                    | Fields beside the common ones                                                                                                                                                                                                                                       | Says                                                       |
| -------------- | ---------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Room open      | `room-open`      | the node's key                                               | `seq`, always 0; `subject`, the owner's person key; `node`, the shared node's block id                                                                                                                                                                              | This room is open, for this node, and this person owns it. |
| Member grant   | `member-grant`   | the node's key                                               | `seq`, from 1; `subject`, a person key; `role`, `edit` or `view`; for a role change, `changes`, the `seq` of the grant it replaces                                                                                                                                  | This person is a member, with this role.                   |
| Member removal | `member-removal` | the node's key                                               | `seq`, from 1; `subject`, a person key                                                                                                                                                                                                                              | This person is no longer a member.                         |
| Epoch          | `epoch`          | the node's key                                               | `seq`, from 1; `epoch`, an integer from 1 (no `subject`)                                                                                                                                                                                                            | A new content key starts here.                             |
| Audience       | `node-audience`  | the node's key                                               | `seq`, from 1; `turn`, `after` and `keeps` (The audience, below); `audience`, one of `people`, `link-view`, `link-edit` and `everyone`; with `everyone`, `domain`, the instance that serves the public page; with a link, `link: { number, public }` (no `subject`) | This is who can open the node beside its members.          |
| Link answer    | `link-answer`    | the node's key                                               | `seq`, from 1; `turn` and `audience`, the audience it answers for; `opens`, one of `nothing`, `live` and `release`, with the members each one has (The link's answer, below) (no `subject`)                                                                         | This is what the link opens.                               |
| Leave          | `member-leave`   | a device of the person leaving                               | `leave: { v, room, person, grant, left_at }`, where `grant` is the number of the statement that makes them a member                                                                                                                                                 | This person leaves the room.                               |
| Accept         | `member-accept`  | a device of the person accepting                             | `accept: { v, room, person, grant, accepted_at }`, where `grant` is the number of the grant they accept                                                                                                                                                             | This person took the node they were named in.              |
| Link join      | `link-join`      | a device of the person joining, and the link's key           | `join: { v, room, turn, person, joined_at }`, where `turn` is the audience it joins by; beside `sig` and `signer`, `link_sig` (Joining by the link, below)                                                                                                          | This person has the link and comes in by it.               |
| Wrap           | `wrap`           | the owner's device, or any member's that holds the key (D26) | `wrap: { v, room, to, kind, epoch, box }`, where `kind` is `person` or `device` and `box` is the box above in standard base64                                                                                                                                       | Here is epoch `epoch`'s content key, for the key `to`.     |

The node's key signed this grant, which makes Bea a member who can edit:

```json
{
  "v": 1,
  "purpose": "member-grant",
  "seq": 1,
  "subject": "1afea65b22d7384e860438900729145b3512413ea610f9b3ad213997962bcbf4",
  "role": "edit",
  "issuer": "47f19c6a447db2b21f216b5a04e6e9c792f23d80757eb5b2d17f6d7b0122c081",
  "issued_at": "2026-12-23T10:05:00Z",
  "sig": "fd567cdc45da58bbef5cb5a2f73139018157c21f0304c41873f7dd2b3b8fad724bf8a6afb8520f6dc4982e1c095afeab974f3681e796057d443ee048449a4600"
}
```

A device never signs under `room-open`, `member-grant`, `member-removal`, `epoch`, `node-audience`,
`link-answer`, `join-answer` (the answer to a request to join, below) or `owner-wrap` (the node's key for
its owner, below), and a reader refuses a device's
signature under any of them, as it refuses one under the person's purposes. A device signs `member-leave`, `member-accept`, `link-join`, `wrap`, `join-request`,
`inbox-invitation` (An invitation in an inbox, below), `link-keep` (a write of a link at an instance,
[instance-api.md](instance-api.md), The links) and `relay-hello`. The HMAC of a request to join is made for `join-request-proof`, and a link's key
signs a join under `link-join-key`. Both are reserved too.

### The numbers of the node's key

The node's key numbers the statements it signs for the log, in `seq`, and the number
orders them: of two statements about one person, the one with the higher number holds
(The roster, below). This replaces the order by `issued_at` that D24 first chose. Times
are whole seconds, so two role changes made in one second had no order, and a clock
that ran ahead on one of the owner's computers outranked the others.

- **The room's open is number 0.** Every grant, removal, epoch, audience and link answer carries an integer
  from 1 to 2^53 − 1.
- **The next number** is one above the highest the signing computer knows for the room:
  the numbers in the log it has heard and those of the statements it signed that still
  wait to be sent.
- **`issued_at` stays in every statement** and says when it was signed, for people to
  read. It orders nothing.
- **The answer to a request to join and an owner wrap carry no number.** They travel
  apart from the log and order nothing in it.

What a reader does with a number it didn't expect:

| The statement                                                             | What a reader does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| It has no `seq`, or one that is no integer from 0 to 2^53 − 1             | Refuses it as `malformed`. It changes no roster and no epoch, and a relay doesn't store it. Nobody outside development made a room before the numbers, so no reader carries a rule for an unnumbered log.                                                                                                                                                                                                                                                                                                                      |
| It is an open with another number than 0, or another statement numbered 0 | Refuses it as `malformed`, the same way.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| It repeats a number the log holds already                                 | Takes both. Two of the owner's computers that each sign before hearing the other give two statements one number. Statements about different people, and an epoch, don't meet. Two audiences are ordered by their turns, and of two link answers the one that opens `nothing` holds, then the one whose signature is lower as text. About one person, the roster's rule for one number decides: a removal holds over a grant, and `view` over `edit`. Every reader then gets the same roster, in whatever order the two arrive. |
| It leaves a gap after the number before it                                | Nothing. A statement the relay refused leaves a gap, and numbers only order.                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

A relay checks a number's form and never its place. It decides nothing about what is
true (D39), and a member reads the same roster from any relay that hands over the same
documents. When a repeated number leaves the stricter word standing, the owner's Aleph
shows that roster, and the owner says what they want again, with the next number.

### The check of a control document

The check takes the document, the room it is asked about and the removals the reader
knows. It runs in this order, and the first step that fails gives the answer.

1. The shape is a control document's, as `relay-format.ts` writes one (`malformed`).
2. The room the document names (its `issuer`, or its body's `room`) is the room asked
   about (`wrong-room`).
3. For a document of the node's key, the signature verifies under the room's key for the
   document's purpose (`bad-signature`).
4. For a leave, an accept, a join or a wrap, the device's signature is checked against its proof as in step
   4 of a block's check in [signed-block.md](signed-block.md), with the purpose
   `member-leave`, `member-accept`, `link-join` or `wrap` (`bad-statement`, `wrong-device`, `bad-signature`,
   `removed`), and a leave's, an accept's or a join's `person` is the person who vouches for the device
   (`wrong-person`).

A document that passes answers with its purpose and, for a leave, an accept, a join or a wrap, the person
and the device that signed it. Whether that person is a member is the roster's to say.
So is whether a join's `link_sig` verifies, because the link's public key is in the audience the join
names.

## The roster (D24)

The roster is what a room's control log says about its members, read in the relay's
order. A reader works it out again at the place of each record, from the control
documents numbered before it.

1. The first document is a room open of the room that passes its check, or the room has
   no roster. Its `subject` is the owner, a member with `edit` at number 0. A second
   open changes nothing.
2. Every grant, removal and leave that passes its check is a claim about one person at
   one number: a grant's and a removal's `seq`, and for a leave the highest number of
   the membership it gives up, which is its `grant` and every grant of the same person
   whose chain of `changes` reaches that grant, at any depth, through grants of theirs
   that pass their check. For each person, the claim with the highest number holds.
3. At one number, a removal or a leave holds over a grant, and of two grants `view` holds
   over `edit`. Every document is read before a claim is weighed, so the roster is the
   same in every order of the documents.
4. A person whose holding claim is a grant is a member, with its role, its number as
   `seq` and, as `since`, its `issued_at`. A person whose holding claim is a removal or
   a leave is not.
5. A member has accepted (`accepted`) when an accept of theirs passes its check and its
   `grant` is the number of a grant of theirs in the log, above the number of every
   removal of theirs and above the `grant` of every leave of theirs. The owner needs no
   accept and reads as accepted.
6. The epoch is the highest an epoch document started, or 0.
7. The roster's own `seq` is the highest number among the statements of the node's key
   that passed their check, which is what the owner's next statement is numbered above.
8. Who can open the node beside its members is what the audience that holds says (The
   audience, below). The roster has it as `audience`, with its `turn`, its `seq`, the
   `digest` of the signed audience, its `keeps`, its `link` where a link opens the node, and
   `last_link`, the highest link number of any audience in the log. It also has `everyone`,
   with the `domain`, where the audience is `everyone`. It has neither while the log holds no
   audience.
9. A person with no grant that stands is a member by a join that counts (Joining by the link,
   below): with `edit`, at the `seq` of the audience the join names, `since` its `joined_at`,
   `accepted`, and `by_link`.
10. While the audience that holds is `link-edit`, a member whose grant says `view` reads as
    `edit`, with `raised`. Their number stays, and they read as `view` again once that
    audience no longer holds.

The members are listed owner first, then by `seq`, then by key. A device removal makes
every signature of its device count for nothing, a leave's and an accept's among them (a
join is the exception, below),
so a leave signed by a device that was removed afterwards no longer ends its person's
membership.

**A leave names its grant** because a member's device can't take a number of the node's
key. It gives up the membership that the statement numbered `grant` gave.

**A grant that changes a role names the grant it changes.** When the owner changes what a
member may do, the new grant carries `changes`: the `seq` of the grant that stood for that
person, which is below its own `seq` (a reader refuses any other value as `malformed`). A
grant that adds someone, by an invitation or a join, carries none. A leave signed before
its device heard of a role change names the grant before, and still gives up the role
change, since that grant names it: the leave holds as it arrives, in any order, and is
never said twice. A grant with no `changes`, after a leave or a removal, is the owner
naming the person again, and a leave that arrives late does not end it. A `changes` that
names no grant of the same person breaks the chain, and its grant counts as one that
adds them. A log written before `changes` existed reads as it did.

**What an audience says, and leaves out** (rule 4 of `docs/plans/network.md`). Everyone in a
node learns from the log that everyone can view it, without asking the instance. The owner's
Aleph signs it once the instance holds the public page, and again once the page is down. It
names the instance and no handle, because the log is kept for good and a page taken down
should leave no name with the relay. A member's Aleph makes the page's address from the
owner's own claim of a handle on that instance and the node's id, and shows none while it
knows no such claim. An audience changes no content key, and
ends no membership but that of someone who came by a link and isn't among its `keeps`. A relay or a
reader from before it refuses the document as `malformed` and reads the rest of the log.

**When a member judges their place.** A device that follows a room is sent the log in
the relay's order, so someone removed and named again meets the removal before the
grant that names them again. A member's Aleph therefore judges its own person's place
(whether they are a member, what they may do, whether it owes an accept) only once the
relay said `caught-up` on that line (The line to a relay, below), and again at each
control document that arrives after it.

It judges against the stay it holds: the number of the grant that began the membership
its person said yes to (`stay` in Where a computer keeps a room, below). It compares that
number with the last stay the log names for the person, reading the grants, removals and
leaves of theirs that pass their check in the order of their numbers, and whether that
stay ended.

| What the log shows                                                 | What the computer does                                                                 |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| The stay it holds, still standing                                  | Carries on, and writes an accept if the roster lacks one                               |
| The stay it holds, ended                                           | Ends it, and keeps the copy that stay's ids give                                       |
| A later stay, still standing, that an accept of the person's names | Marks the stay it held ended, holds the later one, and carries on in the same document |
| A later stay that no accept of theirs names, or that ended too     | Ends the stay it held. The later share waits for the person's word                     |
| An earlier stay, or none                                           | Nothing: the relay holds documents back                                                |

A computer that holds no stay yet, because the person's yes to a node hasn't landed,
holds the stay the log names while it stands, and records it when the node lands. The
owner's computers always hold. A relay that refuses a follow acts on nothing but an
ending: a computer with the room's row and no document ends the stay it holds only when
the relay handed over a removal of its person numbered above that stay, or a leave of
theirs naming that stay's grant or a later one, each passing its check. An old removal a
relay replays alone ends nothing.

### Accepting

A person named in a node by its owner has it only once they accept, and the owner reads
that they haven't yet until then. The accept is that word, kept in the room's log, so
every computer of the owner's reads the same answer, whichever of them was running when
it was given.

- **Who writes one.** The person's Aleph, signed by the device they accept on, and only
  for the stay that computer holds by their word: the log is whole on a line that is up,
  the last stay it names for them is the one the computer holds, and the roster doesn't
  count them as having accepted. A computer comes to hold a stay in three ways: the
  person's yes on it (an Accept, or a join by an invitation's link, recorded when the node
  lands), an accept of theirs in the log that names a grant of a later stay, and the
  record of a later stay of the same room that their other computer wrote into the
  workspace's document (Where a computer keeps a room). It never moves to a later stay
  because the log shows its grant. It names the grant that holds for them then. So an
  accept in the log always means the person said yes, and a computer that was away
  through a removal and a new share writes none for the new one.
- **Once is enough.** A change of role gives the person a grant with a higher number
  and keeps the stay, and the accept of the earlier one still counts (rule 5). Another
  computer of theirs that reads the accept in the log writes none. One that opens the
  node before the accept reached it writes its own, and two accepts of one grant say the
  same thing. Someone removed, or who left, and named again owes a new one, which only
  their yes to the new share writes. A log with no accept of theirs, as one a relay from
  before the accept holds, gets one from the first of their computers that holds the
  stay the log names.
- **A no writes nothing in the room.** Declining a node, and blocking its owner, write
  no document and send the relay nothing. The owner can't tell either from someone who
  hasn't answered. A decline deletes the invitation from the person's inbox, which
  their instance answers the owner for as it did before. A block deletes it the same
  way, once the person's computers hold it back for the day the owner is unblocked
  ([instance-api.md](instance-api.md), What a delete leaves and What Aleph does with an
  inbox).
- **Who may put one.** The relay takes an accept from a device of the member it names,
  as it takes a leave.
- **What a relay learns.** That this person's Aleph took the node, and when. It already
  saw their device follow the room.

## The link

A node can be opened by anyone who has its link, to view it or to edit it. In the examples
Ana owns the node, and Cai comes by the link. What the relay does with these documents is in What the relay takes of a
link, below, and what an instance does is in
[instance-api.md](instance-api.md), The links.

### The link and its keys

The link is `https://<instance>/@<handle>/<node>#<part>`. What follows the `#` is never sent
to the instance. It is 66 characters, the base64url without padding of 49 bytes:

| Bytes    | What they are                                              |
| -------- | ---------------------------------------------------------- |
| 1        | The version, 1                                             |
| 2 to 33  | The link's secret                                          |
| 34 to 49 | The first 16 bytes of the SHA-256 of the node's public key |

Whoever opens a link refuses every document of a room whose key doesn't match those last 16
bytes, before reading anything else in it. Each part reads in one way alone: a text that
decodes to these bytes and isn't what they encode to is refused.

The page that opens a link writes where in the node its reader is after the part: a slash and
the id of a node under the shared one, percent-encoded, and after another slash the place of the
first of its rows that the page shows, from 0. Whoever opens a link from such an address takes
the 66 characters alone, and a place that doesn't read is the start.

**The secret** is HKDF-SHA256 of the node's 32-byte seed, with the room's 32 bytes as salt, the
UTF-8 of `aleph-link-v1` followed by the link's number in four bytes, big-endian, as info, and a
length of 32 bytes. Links are numbered from 1, and a reset takes the next number. So every
computer of the owner's that holds the node's key can make the link again. Three keys come from
the secret by HKDF-SHA256, with the room's 32 bytes as salt and a length of 32 bytes:

| Info                    | What it gives                                              |
| ----------------------- | ---------------------------------------------------------- |
| `aleph-link-key-v1`     | The seed of the link's ed25519 key pair, which signs joins |
| `aleph-link-live-v1`    | The key that seals the room's content key for the link     |
| `aleph-link-release-v1` | The key that seals a release's key for the link            |

A box for a link is the seal above of 32 bytes under the second key or the third: 12 + 32 + 16 =
60 bytes, in standard base64.

### The audience

An audience is a `node-audience`. The audiences of a room stand in one line.

- **`turn`** is its place in the line, from 1, and **`after`** the turn of the audience before
  it, 0 for the first, which is below `turn`. The owner's Aleph makes the turn one above the
  highest it knows.
- **The highest turn holds.** Each audience begins an opening, named by its turn, and ends the
  one before.
- **At one turn** the narrower holds: `people`, then `link-view`, `link-edit` and `everyone`.
  Of two as narrow, the one with the higher link number holds, then the one whose signature is
  lower as text. Two audiences at one turn come only from a relay that lies or was put back to
  an older copy.
- **A reset stays done.** An audience whose link number is below the highest at its own turn or
  an earlier one counts as `people`, with its own `keeps`. The audiences that don't hold at
  their turn are counted in that highest number too. Later turns aren't.
- **`keeps`** lists the person keys of those who came by a link and stay, each once.
- **`link`** is the link's `number` and its `public` key. `link-view` and `link-edit` have it,
  and the other two don't.

An audience with no `turn`, `after` or `keeps` is `malformed`. Nobody outside development made
one.

### The link's answer

A `link-answer` carries what the link opens. `turn` is that of the audience it answers for, and
`audience` the SHA-256 of that audience's canonical JSON with its signature, as 64 lowercase hex
characters.

| `opens`   | Members beside it                                                                                                                          |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `nothing` | None. It closes the link.                                                                                                                  |
| `live`    | `link`; `relay`, the address of the relay that carries the room; `epoch`; `box`, that epoch's content key sealed for the link              |
| `release` | `link`; `release`, the release's number; `digest`, the SHA-256 of the release's sealed bytes; `box`, the release's key sealed for the link |

An answer counts when its `turn` and its `audience` are those of the audience that holds. One
that opens `live` also needs that audience to be `link-edit`, its `link` to be that audience's
and its `epoch` to be the room's. One that opens `release` needs `link-view` and that audience's
`link`. Of several that count, the highest `seq` holds. An answer changes no roster but its
`seq`, starts no epoch, and names nobody who came by the link, since anyone with the address
can read it.

### The release a link opens

A link that views opens the node as its owner last released it, in one piece:

```json
{ "blocks": [ … ], "number": 2, "released_at": "2027-01-02T10:15:00Z", "v": 1 }
```

`blocks` holds the body of each block as a public release would sign it
([signed-block.md](signed-block.md)), with no signature, so no instance takes one as public.
The node comes first. `number` counts the node's releases from 1. The piece is the canonical
JSON of that, compressed with gzip and then sealed (The seal, above) under a key of 32 bytes
drawn for this one sealing. The answer's `digest` is the SHA-256 of the sealed bytes, and its
`box` holds the key, sealed under `aleph-link-release-v1`.

Whoever has the link reads it in this order, and the first check that fails refuses it:

1. The SHA-256 of the bytes is the answer's `digest` (`wrong-digest`). The node's key signed
   that, so one signature covers every block and none of an older release can be mixed in.
2. The link's release key opens `box`, and the key in it opens the bytes (`wrong-key`).
3. They unpack to at most 256 MiB, and hold a release of version 1 with a `number` from 1, a
   time and one block or more, each with a block's shape (`malformed`).
4. Its `number` is the answer's `release` (`wrong-number`).
5. The blocks are the node's (`wrong-node`): the first is the `node` the room's open names, the
   `author` of each is the open's `subject`, no id is there twice, and following `children`
   from the first reaches every block and names none that is missing.

A reset seals the same release again, with its number and its time, under a new key. Someone
who kept a key from before the reset, or from before the next release, opens nothing with it.

### The reading copy

A link that lets people edit opens the live node, whose records only Aleph reads. For a page in
a browser, the Aleph of someone who may edit leaves a copy of the node at the relay:

```json
{ "blocks": [ … ], "card": { … }, "made_at": "2027-01-02T14:05:00Z", "v": 1 }
```

`blocks` are as in a release, with the key of whoever made the copy as the `author` of each.
They hold what the room holds of a row: its text, its kind and the rows under it. A link to a
node outside the shared one is the words "private node", or the day's name for a day. `card` is
the maker's signed profile card, left out for someone who gave no name.

The copy is the canonical JSON of that, compressed with gzip and sealed under the device's key
for the epoch, as a record's bytes are. Its envelope is a record's, with the `kind` `reading` and
no `peer`. A reader of records refuses it, and a reader of copies refuses a record.

**When it is made.** The computer whose record the relay took last makes one when it has typed
nothing for a minute and no other computer's record came after. The one that starts an epoch, or
says who can open the node, makes one at once. None is made while the audience isn't `link-edit`.

**What the relay keeps.** One copy for each room, apart from the records, in place of the one
before it, its bytes counted in the room's. It drops the copy when it stores an audience or an epoch.

**How a page asks for it.** `POST /v1/relay/reading`, the relay's address with `/reading` after
it and `http` in place of `ws`. The body is at most 4,096 bytes:

```json
{ "read": { "asked_at": "2027-01-02T14:06:10Z", "relay": "wss://aleph.example/v1/relay", "room": "…", "v": 1 }, "sig": "…" }
```

`sig` is the link's key's, under `link-read`. The relay answers when the request names it, was
signed within five minutes of its own clock and passes under the link of the audience that holds,
which has to be `link-edit`:

```json
{ "controls": [ … ], "reading": { "bytes": "…", "envelope": { … } }, "removals": [ … ] }
```

`controls` is the room's log in its order, without the wraps. `removals` are the removals of
devices it knows for the people in it. `reading` is null where it holds no copy. A refusal is
`{ "error": { "code", "message" } }`: `malformed` (400), `wrong-relay` or `wrong-time` (403), and
`no-link` (404), which is the same for a room it doesn't have, a link that only views, a link from
before a reset and a wrong signature. The answer names no other site that may read it.

**The check.** The relay isn't trusted. Whoever has the link reads the answer in this order, after
checking the open and the answer that the instance serves, and the first check that fails refuses it:

1. The first of `controls` is an open of the room, for the same `subject` and `node` (`wrong-room`).
   Each document is checked as a member checks it, and the roster is worked out from those that pass.
2. The instance's answer counts for the audience and the epoch of that roster (`wrong-answer`).
3. There is a copy (`none`), and its envelope has the shape above (`malformed`).
4. Its signature passes for its `author`, by a device nobody removed (`bad-signature`).
5. The SHA-256 of the bytes is its `digest` (`bad-digest`).
6. It is for this room, by someone who may edit now, under the room's epoch (`wrong-room`,
   `not-member`, `not-editor`, `stale-epoch`, `unknown-epoch`).
7. The key in the answer's `box` opens the bytes (`wrong-key`), which hold a copy (`malformed`).
8. The blocks are the node's and by the maker's key (`wrong-node`).
9. The card is the maker's own, signed by a device of theirs (`bad-card`).

The relay can withhold a copy or hand over an older one of the same epoch. So the page says when the
copy was made and by whose Aleph.

### Joining by the link

A `link-join` has two signatures of its body. `link_sig` is the link's key's, under
`link-join-key`, and shows that the person has the link. `sig` is their device's, under
`link-join`, with its proof in `signer`, and shows that they want in.

A join is **valid** when both signatures pass and the audience that holds at its `turn` is
`link-edit` with the link that signed. It **counts** when it is valid and

- every audience that holds at a later turn has its person in `keeps`, and
- the `seq` of the audience it names is above every removal and every leave of theirs.

Of two that count, the one of the lower turn stands. Of two valid joins of one person at one
turn, the earlier `joined_at` is shown as `since`, which decides nothing else.

- **A late join gives nothing.** One that arrives after the link closed is kept out by the
  audience that closed it, wherever the relay places it in the log.
- **Ending it.** A removal numbered above the join's number ends it, and so does a leave whose
  `grant` is that number. The same opening never brings the person back.
- **Naming someone who joined.** The grant's `changes` is the join's number. A valid join stands
  in the chain of `changes` as a grant does, and as the person's accept, also after its opening
  ended. So their stay goes on and they are asked nothing. A grant without `changes`, after a
  join that ended, adds them again and waits for their accept.
- **A computer removed later.** A join stays valid when the device that signed it is removed
  afterwards, because its person would otherwise lose the node with an old computer and couldn't
  sign again after a reset. The check of a document on its own still refuses it (`removed`), which
  is what a relay goes by when it is asked to store one.
- **Opening a link in Aleph.** The room is judged by the link's fingerprint first. Then come the
  signatures, the owner and the node the address names, and last the answer's `turn` and `seq`,
  which Aleph keeps for each room and never goes below. The join is made once, kept until the
  relay answers it, and sent again after a restart. The link itself is kept nowhere.

## A record

A record is a change's envelope ([signed-block.md](signed-block.md), A change's
envelope) over sealed bytes, with three fields beside N2's four. The digest is the
SHA-256 of the sealed bytes, so the relay checks a record without reading it.

| Field of `change` | Type and encoding                                | Holds                                                                   |
| ----------------- | ------------------------------------------------ | ----------------------------------------------------------------------- |
| `room`            | the room's name, 64 lowercase hex characters     | The room.                                                               |
| `epoch`           | an integer from 0                                | The epoch of the content key the bytes are sealed under.                |
| `kind`            | `update` or `checkpoint`                         | The author's own operations, or a snapshot of the whole document (D28). |
| `peer`            | a 64-bit number in decimal, with no leading zero | The Loro peer whose operations an update holds.                         |

This is the body of an update by Ana's desktop at epoch 0:

```json
{
  "v": 1,
  "room": "47f19c6a447db2b21f216b5a04e6e9c792f23d80757eb5b2d17f6d7b0122c081",
  "author": "0ae8ccf2384f5b3192c27f0cb4a6e8119aee0fd2ceb8557d6b5240c0f8ac9013",
  "digest": "8b1ea42d570338974f7d29c19990fe751f0d2733e1d1725fc2dd219f79de797d",
  "epoch": 0,
  "kind": "update",
  "peer": "12345678901234567890"
}
```

The check of a record takes the envelope, the sealed bytes, the removals and the roster
at the record's place, and needs no key. It runs in this order.

1. The change's check of [signed-block.md](signed-block.md), whose reasons come back as
   they are. It holds `epoch`, `kind` and `peer` to their forms where they are given.
2. The body carries all three (`malformed`).
3. Its room is the roster's (`wrong-room`).
4. Its author is on the roster (`not-member`) with `edit` (`not-editor`).
5. Its epoch is the roster's. An older one is `stale-epoch` (D27), and a newer one is
   `unknown-epoch`.

A member then opens the sealed bytes with the content key of the record's epoch, under
the key of the device that signed the envelope. A seal that doesn't open is `bad-seal`.
D29's last check, that every operation in the bytes belongs to the peer the record
names, reads Loro's bytes and is the member's app's.

### What a record's bytes hold

An update's bytes, once opened, are the operations of one Loro peer, as Loro exports
them (`updates-in-range`, for the span of that peer's counters the record carries). A
device sends only its own operations (D7), and each copy of the document it opens (the
main process's and each window's) has a peer of its own, so a device signs for several
peers and a record names one.

A member's app runs D29's last check on them. It reads which peers the bytes hold, and
refuses the record (`wrong-peer`) when they hold a peer other than the one the envelope
names, or when that peer was first named by a record of another device. The app keeps
the table that joins each peer to the device that first named it, and a checkpoint
carries it, so a member who starts from a checkpoint holds the same table. Beside it
the app keeps the person of each device, from the records it checked, and a checkpoint
carries that too: History names who made a change by it. For a device the app has heard
from itself, its own record holds over a checkpoint's.

A checkpoint's bytes, once opened, are a frame:

| Part     | Bytes                     | Holds                                                                                                                                    |
| -------- | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| length   | 4, an integer, big-endian | The length of the head.                                                                                                                  |
| head     | as many as `length` says  | JSON in UTF-8: `{ "v": 1, "peers": { "<peer>": "<device key>" }, "persons": { "<device key>": "<person key>" } }`, the two tables above. |
| snapshot | the rest                  | Loro's snapshot of the whole document.                                                                                                   |

A frame that doesn't read (a length past the bytes, a head that is no JSON or of another
version, a peer or a key out of its form) is refused (`bad-checkpoint`). A head
without `persons` reads as one that names none. The `peer` of a
checkpoint's envelope is the peer of the copy that wrote it, and is not checked against
the snapshot, which holds every member's operations.

A device sends the operations that build a node as update records before its first
checkpoint, since a checkpoint stands for records the room holds. It writes none while its
document holds operations that wait for ones they build on, because the snapshot would leave
them out and the relay drops the records a checkpoint covers.

### What a presence update holds

A presence update (D18) is sealed as a record's bytes are, under the sending device's key
for the room and the epoch, and is never stored. Opened, it is a frame of the same form:
four bytes of length, a head, and the rest. The head is the sender's proof as
[identity.md](identity.md) defines it, `{ "device": "…", "statement": { … } }`, and the
rest is the bytes the sender's window made (Loro's ephemeral store). A member's app shows
a presence only when the proof's device is the one the relay named, the statement
verifies, its issuer is on the roster, and the device was not removed.

## The request to join (D32)

An invitation link names the relay, the room, an invitation's id (32 lowercase hex
characters) and a secret (64 lowercase hex characters, 32 bytes). The secret gives two
keys, each HKDF-SHA256 of its 32 bytes with the salt the room's 32 bytes and a length of
32 bytes: the proof's key, for the info `aleph-join-proof-v1`, and the card's key, for
the info `aleph-join-card-v1`.

The request is `{ request, sig, signer }`, signed by a device of the person asking under
`join-request`. Its body is `{ v, room, invite, person, card, requested_at, proof }`:

- `card` is the person's signed profile card ([signed-block.md](signed-block.md), The
  profile card), as the UTF-8 of its canonical JSON, sealed under the card's key with a
  random nonce, in standard base64. The relay reads no name (D30).
- `proof` is the HMAC-SHA256, under the proof's key, of the signing bytes of the body
  without `proof`, for the purpose `join-request-proof`, as 64 lowercase hex characters.

The owner's Aleph checks a request against the invitation it made, in this order.

1. The shape is a request's, as `relay-format.ts` writes one (`malformed`).
2. Its room is the invitation's (`wrong-room`), and so is its invitation id
   (`wrong-invite`).
3. The device's signature is checked against its proof, with the purpose
   `join-request` (`bad-statement`, `wrong-device`, `bad-signature`, `removed`), and
   `person` is the person who vouches for the device (`wrong-person`).
4. The proof is the one the invitation's secret makes, compared in constant time
   (`bad-proof`).
5. The card opens under the card's key, and it is a card of `person` that passes the
   card's check (`bad-card`).

Whether the invitation was used already, or is older than seven days (D33), is the
owner's to know from what it kept of the invitation.

### The answer to a request its invitation can't take

When a request passes these checks for an invitation that answered someone else, was
cancelled, or is older than seven days, the owner's Aleph turns it away with a statement
of the node's key, `{ v, purpose, subject, invite, answer, card?, issuer, issued_at, sig }`,
signed as the control log's statements are, for the purpose `join-answer`:

- `subject` is the person who asked, and `invite` the invitation the request named;
- `answer` is `used` (it answered someone else's request, or was cancelled) or `ended`
  (its seven days passed);
- `card`, when the owner has one, is the owner's signed profile card as the UTF-8 of its
  canonical JSON, in a box for the device that signed the request (the box of a wrap,
  above), in standard base64. Only that device reads the name, and the relay reads none.

It travels apart from the control log, in the relay's `turn-away` and `turned-away`
messages, and is never a control document: a reader refuses one in the log. A reader
checks the shape (`malformed`), that `issuer` is the room's key (`wrong-room`), and the
signature under it (`bad-signature`), then opens the card with the device's seed and
reads it only when it passes the card's check. Since the node's key signs it, a relay
can't make one up: a relay that drops it only leaves the request waiting.

The owner's Aleph keeps an invitation's secret for fourteen days from its making (its own
seven, then the seven a request made on its last day waits), so it checks the proof of
every request it answers, and a person who doesn't hold the link never gets an answer or
the owner's card.

## An invitation in an inbox

Naming a person in a node grants them in the room and wraps the content key for their
person key at once (The room's control log, above). What tells them is an invitation
left at their own instance, in their inbox. It reaches someone on another instance, and
someone whose Aleph is closed when the node is shared. This section is the document
alone: the inbox that holds it, with its routes, its counts for each inbox and each
sender and the keys an operator bars, is the instance's
([instance-api.md](instance-api.md), The inbox).

**Every computer of the person opens it.** A person has one key of their own, and each of
their computers has a key of its own ([identity.md](identity.md)). Only some computers
hold the person's key: a second computer approved with the code words holds its own key
alone, and so does a phone. So what an invitation says is sealed once, under a key drawn
for that invitation, and that key is wrapped for the person's key and for each of the
person's computers the sender knows of. A computer opens the wrap made for the key it
holds.

The invitation is `{ invitation, sig, signer }`, signed by a device of the person who
shares, under `inbox-invitation`. Its body is in clear, so that the instance can check
it and hold its sender to limits:

| Field of `invitation` | Type and encoding                                                         | Holds                                                                                                                                                                                            |
| --------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `v`                   | the integer `1`                                                           | The format's version.                                                                                                                                                                            |
| `to`                  | 64 lowercase hex characters                                               | The person it is for, whose inbox it is left in.                                                                                                                                                 |
| `from`                | 64 lowercase hex characters                                               | The person who shares: the one who vouches for the device that signed.                                                                                                                           |
| `handle`, `domain`    | a handle claim's `name` and `domain` ([instance-api.md](instance-api.md)) | The sender's handle and the instance it is on, as the sender states them. An operator reads them to hold a sender to limits and to bar one. Nobody has checked them when the invitation arrives. |
| `room`                | 64 lowercase hex characters                                               | The node's key. An inbox keeps one invitation for each `from` and `room`, a later one in place of the earlier.                                                                                   |
| `wraps`               | a list of 1 to 17 wraps, each `{ to, box }`                               | The invitation's key, wrapped once for each key that opens it (The wraps, below).                                                                                                                |
| `sealed`              | standard base64, at most 4,096 bytes once decoded                         | What only the person's computers read, sealed under the invitation's key (The box, below).                                                                                                       |
| `sent_at`             | `2026-12-23T10:15:00Z`                                                    | When it was signed.                                                                                                                                                                              |

Ana's desktop invites Bea to her list of bookshops (the vector `invitation`, whose
`sealed` is 1,212 characters and is shortened here, as the proof is). Bea has a laptop
that she approved with the code words, so the invitation holds two wraps: the first is
for Bea's own key, and the second is for the laptop's key, `93fb5e76…8656`.

```json
{
  "invitation": {
    "v": 1,
    "to": "1afea65b22d7384e860438900729145b3512413ea610f9b3ad213997962bcbf4",
    "from": "0ae8ccf2384f5b3192c27f0cb4a6e8119aee0fd2ceb8557d6b5240c0f8ac9013",
    "handle": "ana",
    "domain": "aleph.example",
    "room": "47f19c6a447db2b21f216b5a04e6e9c792f23d80757eb5b2d17f6d7b0122c081",
    "wraps": [
      {
        "to": "1afea65b22d7384e860438900729145b3512413ea610f9b3ad213997962bcbf4",
        "box": "nMWr5rgNommz7fZCS6uG9pBQtluyCKYT3ldeBXCqIEL5wt5kOKAvLjQCPUMqq7b3HpWrljG33kvrT7ME/kFR68VUTXOgpVjTQx8AItpUuWntINxRj2JkYTLamc4="
      },
      {
        "to": "93fb5e76bcee14c56f1c66007bbbbfe0dc2fe8c8717f4bb2c9310210ace58656",
        "box": "GwJCSU7s0DbswG0+MJV+S7On0viZVfKhKv75MwK/A2ykJAH4upO6sSOT7EExH64XoHTACwGA+MOpAkXmrYhfl/nrner2YD5G8oNJyzbTd3wbV56ajcN5z0MKu64="
      }
    ],
    "sealed": "fZwidpCQHFvALrzwP7KVnYmR…",
    "sent_at": "2026-12-23T10:15:00Z"
  },
  "sig": "7de8c6a649fc1b85d90250c7a8e9c027d989b891e98c028fc7ed5198b46a3b5dd0734ad6fdb6a04287c1f9410929724bb06562d7bf1b4c0e2294646c4f7e5406",
  "signer": { "device": "a19e243b68c894969618de08a73f0b0eb26cab4b5e8d6de3f3fde13fd2638051", "statement": { … } }
}
```

Bea's seed opens the first wrap and her laptop's seed opens the second. Both give the
same 32 bytes, and those open the box, which holds Ana's relay
(`wss://relay.example/v1/relay`), the node's block, the role `edit`, the title
`Bookshops to visit` and Ana's card.

### The wraps

The sender's Aleph draws 32 random bytes for each invitation it makes. They are the
invitation's key, which seals that one box and nothing else. An invitation made again
for the same person and room draws a new key. Each wrap carries that key to one key
of the person's:

| Field of a wrap | Type and encoding                              | Holds                                                                                                                                        |
| --------------- | ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `to`            | 64 lowercase hex characters                    | The key the wrap is for: the person's own key, or the key of one of their computers.                                                         |
| `box`           | standard base64 of 92 bytes, so 124 characters | The box of a wrap (The seal, above) that holds the invitation's key, made for the X25519 key that `to` converts to, with an info of its own. |

The box differs from a content key's in one thing: the HKDF's info is the UTF-8 of
`aleph-inbox-v1`. So a wrap of an invitation's key opens as no other box, and no other
box opens as it.

Three rules hold the list, and the check below reads all three with no secret:

- One wrap is for `to`, the person's own key. Every invitation has it, so a computer
  that holds the person's key always opens what was sent.
- No two wraps are for one key.
- There are at most 17 wraps: the one for the person's key and one for each of at most
  16 computers.

The reference code writes the wrap for the person's key first and the computers' after
it. A reader finds its wrap by `to` and holds the list to no order.

**Which computers get a wrap.** The sender's Aleph asks the person's instance for the
person's computers (`readDevices`, [instance-api.md](instance-api.md)). It makes a wrap
for a computer when the person's key signed a `device` statement that names it, and no
removal signed by the person's key names it, among those the instance lists and those
the sender holds already. The sender checks both signatures itself. An instance that
put a key of its own in the list would be handed a wrap and could read the invitation,
so a statement whose signature fails counts for nothing, and neither does one signed by
another person. A statement that names 64 characters no wrap can be made for is passed
over too, so that it stops no invitation. When more than 16 computers are left, the 16
whose statements are the latest get a wrap, and statements of the same second go by
their key, the lower first. A person whose instance lists no computer gets the wrap for
their own key alone.

Whoever reads an invitation reads the keys of the person's computers in `wraps`. They
are no secret, since `readDevices` serves the same statements to anyone who asks.

### The box

`sealed` is a seal as The seal, above, describes it: AES-256-GCM under the invitation's
key, with a random nonce, written as the nonce, the ciphertext and the tag. It holds
the UTF-8 of the canonical JSON of:

| Field   | Type and encoding                                                | Holds                                                                                             |
| ------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `v`     | the integer `1`                                                  | The version of what the box holds.                                                                |
| `relay` | a relay's address the app connects to, of at most 255 characters | Where the room is.                                                                                |
| `node`  | a block's id                                                     | The shared node's block, as the room's open names it.                                             |
| `role`  | `edit` or `view`                                                 | What the grant lets the person do, for the words of the request. The room's roster is what holds. |
| `title` | a string                                                         | The node's name as plain text on one line, of at most 200 characters.                             |
| `card`  | a signed profile card ([signed-block.md](signed-block.md))       | The sender's card, whose name has at most 64 characters by the card's own rules.                  |

**What it carries, and what it never carries.** The relay's address and the room are
all a member's device needs to follow the room, and the grant and the wrap that make
the person a member are in the room's log already. So an invitation never holds a
content key, the node's key, an invitation's secret or a link's secret, in the box
or outside it. The invitation's key opens its own box and nothing in the room. An
instance that keeps, loses or leaks an inbox gives nobody the node: whoever reads an
invitation that isn't theirs learns the room's name and the keys of the person's
computers, and the relay refuses the room to anyone the roster doesn't name.

### The check of an invitation

The check takes the invitation, the person whose inbox it is and the removals the
reader knows, and needs no secret. The instance runs it before it keeps an invitation,
and the person's Aleph runs it again. It runs in this order, and the first step that
fails gives the answer.

1. The shape is an invitation's, as `inbox-format.ts` writes one (`malformed`). The
   three rules of the wraps that can be read from the list alone are part of the shape:
   each wrap has a key and a box of 92 bytes, no two are for one key, and one is for
   `to`.
2. The box is at most 4,096 bytes, and there are at most 17 wraps (`too-large`). No
   signature has been read yet.
3. `to` is the person whose inbox it is (`wrong-inbox`).
4. The device's signature is checked against its proof, with the purpose
   `inbox-invitation` (`bad-statement`, `wrong-device`, `bad-signature`, `removed`), and
   `from` is the person who vouches for the device (`wrong-person`).

An invitation that passes answers with `from`, the device, the handle, the domain and
the room. The check can't tell whether a wrap opens, or whether its key is a computer
of the person's: the first is the opener's to find out, and the second is the sender's
to know.

### Opening one

The person's Aleph opens an invitation that passed its check, with the seed of one key
the computer holds. A computer that holds the person's key opens with that seed, since
every invitation has its wrap. A computer that holds its own key alone opens with its
own seed. The first step that fails gives the answer.

1. A wrap's `to` is the public key of the seed (`no-wrap`). A computer approved after
   the invitation was made has none, and neither has a stranger. Such a computer may be
   passed the key by another of the person's (A key passed between a person's computers,
   below), and goes on from step 2 with that box.
2. That wrap's box opens with the seed, for `aleph-inbox-v1`, and gives 32 bytes, and
   `sealed` opens under them (`bad-seal`).
3. What the box holds is JSON in UTF-8 of the shape above, its `card` held only to be
   an object (`bad-content`). A relay's address with a query or a fragment is no
   relay's address, so nothing rides on it.
4. The card passes the card's check, with the removals the reader knows, and its author
   is `from` (`bad-card`). The card ties the box to its sender: a box copied into
   another person's invitation holds a card that isn't theirs.

It then cleans and cuts the title (below) and answers with the relay, the node, the
role, the title, whether the title was cut, and the card. Before it shows the handle as
the sender's, it asks the handle's instance whether that handle is the key `from`, as
naming a person does. When it follows the room, it holds the invitation to the room's
open: the open names the same `node`, and its owner is `from`.

Aleph fetches nothing of the node before the person accepts: a request is shown from
the invitation alone. Accepting follows the room on the invitation's relay as a member
does. A relay that refuses the follow, or a room whose open names another node or
another owner, gives no node, and the person is told that it is no longer there.

A computer answered `no-wrap` still reads the body: who sent the invitation, under
which handle, and for which room. It can't read the title, the card or the relay.

### A key passed between a person's computers

A computer the sender made no wrap for can still be given the invitation's key by another
of the person's computers, which opens the invitation itself. It does so in a note, one
JSON file for each computer that writes one, `.aleph/inbox-notes/<device key>.json` in the
workspace's folder. That computer alone writes it.

| Field        | Value                                           | What it says                                                              |
| ------------ | ----------------------------------------------- | ------------------------------------------------------------------------- |
| `v`          | `1`                                             | The version.                                                              |
| `person`     | a public key                                    | The person whose computers the note is for, and whose device wrote it.    |
| `domain`     | a domain                                        | The instance the person's inbox is on.                                    |
| `written_at` | a time                                          | When it was written.                                                      |
| `keys`       | a list of at most 1,000, each `{ of, to, box }` | An invitation's key, wrapped for the computer `to`.                       |
| `yes`        | a list of at most 200 hashes, none twice        | Kept for an accept another computer finishes. Aleph writes an empty list. |

`of` is the SHA-256 of the invitation's `sig`, hashed as its 128 hex characters in UTF-8.
`box` is the wrap the sender would have made for `to`, 92 bytes in base64. The body is
signed by the writing device under the purpose `inbox-note`, and the file holds
`{ note, sig, signer }`. A note never holds a title, a name or a handle, sealed or not.

A reader checks a note in this order, and takes nothing from one that fails: its shape and
version, the device's statement and signature with the removals the reader knows, that
the device and `person` are the reader's own person, and that the file goes by the
device's key. A file refused because its computer was removed is deleted. Any other refused
file is left alone. A file over 512 KB isn't read.

The writer passes a key only after it opened the invitation with it, only for an
invitation the person may still answer, and only to approved computers the sender made no
wrap for. What a passed key opens is still proved by the sender's signature over the
box, so a false key opens nothing (`bad-seal`). A computer that goes by no handle takes
`domain` as its person's instance, and one that has an instance already keeps it.

Someone who reads the folder learns the instance's domain, the computers' public keys, how
many invitations wait for a later computer, and when the note was written.

### The caps

Requests would be a channel for spam through titles and names (`docs/plans/network.md`,
section 5), so both are held to N5's limits. Characters are counted as Unicode code
points, as a name's are.

| What                | At most        | Who holds it, and what happens past it                                                                                                                                                                                                                                                                   |
| ------------------- | -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The title           | 200 characters | The sender's Aleph cleans and cuts it before it seals it. The reader cleans and cuts again whatever the box holds, and says that it cut, so a window can show an ellipsis. A reader never refuses an invitation for its title's length.                                                                  |
| The sender's name   | 64 characters  | The card's own rules ([signed-block.md](signed-block.md), The name's rules). A card with a longer name fails the card's check, and the invitation is refused (`bad-card`).                                                                                                                               |
| The relay's address | 255 characters | The reader. A longer one is `bad-content`.                                                                                                                                                                                                                                                               |
| The box             | 4,096 bytes    | The instance, which can't read a title or a name and so counts bytes. It refuses a longer one (`too-large`). A title of 200 characters, a card whose name has 64 and a relay's address of 255 make a box of about 2,200 bytes, at four bytes of UTF-8 a character of the title and of the name.          |
| The wraps           | 17             | The instance and every reader (`too-large`). The sender's Aleph wraps for the person's key and for at most 16 computers, those with the latest statements when the person has more. A computer left out is passed the key by another.                                                                    |
| The whole document  | 12,288 bytes   | The instance, as canonical JSON, unless its operator sets another number (`invitation_bytes`, [instance-api.md](instance-api.md), Limits). The fullest invitation the caps above allow is 10,177 bytes: a box of 4,096 bytes, 17 wraps of 207 bytes each, a handle of 32 characters and a domain of 253. |

**Cleaning a title.** The steps run in this order, so that every reader shows the same
text:

1. Every control character, format character, line separator and paragraph separator
   that isn't white space is taken out, except the two joiners (U+200C and U+200D),
   which emoji and some scripts need. That takes out the marks that reverse the reading
   direction.
2. Each run of white space, line breaks among them, becomes one space (U+0020).
3. A space at the start goes, and so does one at the end.
4. When more than 200 code points are left, the first 200 stay, a space at their end
   goes, and the reader knows that it cut.

A hidden character between two spaces therefore leaves one space. White space is
Unicode's `White_Space` property, and the categories are those of Unicode 17.0, as for a
name ([signed-block.md](signed-block.md), One Unicode version). Cleaning a title that is
clean already changes nothing.

## The node's key for its owner (D23)

Only the owner invites and removes, because only the owner holds the node's key. The
computer that shared the node made that key, so the owner's other computers, and a
computer set up later from the owner's recovery sheet, need it carried to them. An
**owner wrap** carries it: a statement of the node's key,
`{ v, purpose, subject, kind, box, issuer, issued_at, sig }`, signed as the control log's
statements are, for the purpose `owner-wrap`:

- `subject` is the ed25519 key the wrap is for, and `kind` says which: `person`, the
  owner's person key, or `device`, the key of one of the owner's computers;
- `box` is the 32-byte seed of the node's key in a sealed box for `subject`, in standard
  base64. The box is the one a wrap of a content key uses (above), with one difference:
  the HKDF's info is `aleph-owner-wrap-v1`. It is 92 bytes long: the one-time X25519
  public key (32), the nonce (12), the ciphertext (32) and the tag (16);
- `issuer` is the node's key, which is the room's name.

```json
{
  "v": 1,
  "purpose": "owner-wrap",
  "subject": "0ae8ccf2384f5b3192c27f0cb4a6e8119aee0fd2ceb8557d6b5240c0f8ac9013",
  "kind": "person",
  "box": "b7sA/JyGLNzzNb9nquJslwAl4IvcehaXagQxZ1BJzgzeCPts+XdxlnY1AVnp45Z+9W2d2eZhG+c319/h9UOBut3CZYP6lLQMMtGdClsyO+ZGyKr4DdirfK6vALk=",
  "issuer": "47f19c6a447db2b21f216b5a04e6e9c792f23d80757eb5b2d17f6d7b0122c081",
  "issued_at": "2026-12-23T10:00:00Z",
  "sig": "90185d16fa63733d835b8032c8974445d891cd6d98a9e51a0bd8de46f844e6088d8db3506bf80d1ce3356f17b607661ae0109d1f8806810c83ce00a8e5639707"
}
```

The different info means a box of one kind never opens as the other: an owner wrap's box
put in a content key's wrap opens to nothing, and a content key's box put in an owner
wrap opens to nothing.

**Who makes one.** A computer that holds the node's key, since that key signs it. The
owner's Aleph makes one for the owner's person key once the relay holds the room, and one
for each of the owner's other computers that is approved and not removed, again whenever
the owner approves a computer. The wrap for the person's key is what a recovery sheet
brings back: a computer that holds the person's key opens it, whatever its device key.

**Who reads one.** A reader checks the shape (`malformed`), that `issuer` is the room's
key (`wrong-room`), and the signature under it (`bad-signature`). It then opens the box
with the seed of `subject`, and takes what it holds for the node's key only when those 32
bytes are a seed whose ed25519 public key is the room's name. That last check means a
wrap gives the room's own key or nothing, whoever wrote it.

**Where it travels.** Apart from the control log, as the answer to a request to join
does, in the relay's `put-owner-wrap` and `owner-wrap` messages. It is never a control
document: a reader refuses one in the log, and it changes no roster. The relay takes one
from the owner's devices alone, keeps one for each `subject`, a later one in place of the
earlier, and sends them to the owner's devices alone.

**What each party can learn from it.**

| Party                                      | What it is sent                                                                                                                                           | What it can learn                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The relay                                  | Every owner wrap of the room, which it stores.                                                                                                            | The room, the key each wrap is for and its kind, when it was issued and received, and 92 bytes it can't open. So it learns how many of the owner's computers were given the node's key, and when. It knew the owner's person key from the room's open, and it sees a computer's key in that computer's hello. It can refuse to store a wrap or to hand one over, which leaves that computer unable to invite. It can't make one, since the node's key signs each. |
| A member who is not the owner              | None. The relay sends owner wraps to the owner's devices alone, and they are no part of the control log, the records or the checkpoints a member is sent. | Nothing from the relay. A member who is handed one by a relay that breaks this rule reads the same public fields the relay reads. The box opens only with the seed of `subject`, which is the owner's person key or one of the owner's computers', so no key a member holds opens it: neither a content key, nor the member's person or device key.                                                                                                               |
| A removed member                           | None, as before the removal. After it the relay refuses the room to that person's devices.                                                                | The same as a member: nothing to open. A removal needs no new owner wrap, because no member ever held a key that opens one.                                                                                                                                                                                                                                                                                                                                       |
| A computer of the owner's that was removed | Its own wrap, if the relay knows no removal of it, which a relay that runs alone doesn't.                                                                 | The node's key, if it didn't hold it already. A removal can't take the node's key back from a computer that read it, as it can't take the person's key back from one that holds it ([identity.md](identity.md)). The owner's Aleph makes no wrap for a computer once it is removed.                                                                                                                                                                               |

## The hello

A relay opens each connection with a challenge, 32 random bytes as 64 lowercase hex
characters. The device answers `{ hello: { v, challenge, relay }, sig, signer }`,
signed under `relay-hello`, where `relay` is the address the device reached the relay
at, so the signature opens no other relay. The relay checks the shape (`malformed`),
then that the challenge and the address are its own (`bad-hello`), then the device's
signature against its proof, whose reasons come back as they are.

## The line to a relay

A device and a relay speak JSON messages over one WebSocket, at `/v1/relay`, as text
frames of UTF-8. The messages are in `types/relay.ts`, and `relay-format.ts` checks
their shape. A relay's address is `wss://`, or `ws://` for `localhost`, `127.0.0.1` and a
`.local` name, and it runs alone or inside an instance.

### A connection

1. The relay sends `challenge`, with the versions of the messages it speaks (below).
2. The device sends `hello` (The hello, above), with the version the line goes on in.
3. The relay sends `welcome`, with the `person` and `device` it took from the hello and the
   `limits` it holds rooms to. Any other message before the hello is refused (`no-hello`),
   and a hello that fails closes the connection (code 1008).

**The versions of the line.** People update Aleph and operators update their relay on
different days, so each says what it speaks before anything else is read:

```json
{ "type": "challenge", "protocol": { "oldest": 4, "newest": 4 }, "challenge": "…" }
{ "type": "hello", "protocol": 4, "hello": { … } }
```

A version is an integer from 1, and this file describes version 4, which brought the documents of a link. In
version 3 an epoch came with the wraps of its key, and version 2 brought the marks (below). The three were spoken in
development alone. The device takes the
newest version both speak. When they share none, it signs nothing, closes the line and says
which side is older: this Aleph, when the relay's `oldest` is above its own newest, or else
the relay. It tries again every 30 seconds at most, since the relay may be updated meanwhile,
and the node and what waits to be sent stay as they are. The relay refuses a hello in a
version outside its range (`bad-protocol`) and closes the connection (code 1008). Every later
version keeps these two messages readable: `type`, `protocol` and the `challenge` of the
first, and `type` and `protocol` of the second. Neither signature covers the version, because
only the two ends of the line read it. A change that an older side would misread raises
`newest`, and `oldest` once the older messages are no longer understood
(`packages/shared/src/relay-protocol.ts`).

A connection then follows any number of rooms. Bytes travel in standard base64. A request
carries `id`, the sender's own number, and the relay answers it with `ack` (with `n`, the
number it gave what it stored, and `mark`, below) or with `error` (with `code` and one English sentence for a
developer). A request with no answer when the line drops is sent again after the next
welcome, and a record sent twice is taken twice and reads the same.

| A device sends                                                                                                                                                     | What the relay does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `open` with `id`, `room` and `control`, the room's open                                                                                                            | Stores it when the open is signed by the room's key and names the sender's person as owner, the person may open rooms here (below), no room of that name is open and the owner holds fewer rooms than the limit.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `follow` with `room`, `control` and `record`, the last numbers the device holds (0 for none), and `marks`, `{ control, record }`, the mark of each (null for none) | For a member's device: sends the control documents after `control`, then `caught-up`, then the records after `record`. A device whose `record` is below the checkpoint's own number gets the checkpoint, in its place by number, and of the records after the ones it covers those the device hasn't heard. A device that is ahead of the relay is sent `went-back` and then everything from the start (below). The owner's devices are then sent each waiting `knock` and each `owner-wrap` the room holds. For anyone else: `not-allowed`, followed by `turned-away` when the owner answered that person. Someone who was a member is first sent, as `control`, each grant and each removal about them, each leave and each link join of theirs and, when they ever joined by the link, each audience, all after `control` and in the log's order.                                                                          |
| `put-control` with `id`, `room`, `control` with an audience maybe `joins`, and with an epoch `wraps`                                                               | Stores a grant, a removal, an epoch, a leave, an accept or a wrap that passes its check. A document the node's key signs is taken from the owner's devices alone, and a leave, an accept or a wrap from a member's own. An epoch is the one after the room's own (`stale-epoch` otherwise), so of two started at once the first holds. It comes with the wraps of its content key, at least one and each signed by its sender's person, and the relay stores them after it in the same write or stores nothing. So a computer that stops in between leaves no epoch whose key nobody was given. The sender hears each wrap as a `control` after the `ack`, which gives the epoch's own number. A grant drops the person's waiting knock. An audience, a link answer and a link join are held to What the relay takes of a link, below. After a removal, a leave or an audience, a former member's connections stop following. |
| `put-back` with `id`, `room` and `controls`, at most 200 control documents                                                                                         | Takes back what the relay lost (A relay put back to an older copy, below).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `put-record` with `id`, `room`, `envelope`, `bytes` and, for a checkpoint, `covers` and `covers_mark`                                                              | Stores a record signed by the sending device whose author has `edit` at the room's epoch (A record, above). A checkpoint says the number of the last record it `covers` and that record's mark (null for none). The number lies between the room's checkpoint and the room's last record, so a checkpoint is always written by a device that took the one before it, and the mark is the room's own for that number (`bad-covers` otherwise). The relay drops the records it covers and the checkpoint before it in the same write.                                                                                                                                                                                                                                                                                                                                                                                           |
| `presence` with `room`, `epoch` and `bytes`                                                                                                                        | Passes it to the room's other connections with the sender's `device`, and keeps nothing. The sender follows the room, and the bytes are held to a record's limit.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `put-reading` with `id`, `room`, `envelope` and `bytes`                                                                                                            | Keeps the copy a page reads (The reading copy, above), signed by the sending device for someone who may edit now, at the room's epoch. `not-allowed` while the audience isn't `link-edit`, `record-too-large` past a checkpoint's limit and `room-full` past the room's. Nobody in the room is sent it, and its `ack` carries `n` 0.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `knock` with `id`, `room` and `request`                                                                                                                            | Keeps a request to join from a device that isn't a member's, at most one waiting for each person, and hands it to the owner's devices. A new one replaces the person's waiting knock. A knock lapses after seven days. One that names the invitation the owner turned this person away from is answered with `turned-away` and not kept.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `turn-away` with `id`, `room` and `answer`                                                                                                                         | Takes the owner's answer (above) from the owner's devices, for a knock that waits from that person with that invitation (`no-knock` otherwise), keeps it in the knock's place for seven days and sends it to that person's connections.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `put-owner-wrap` with `id`, `room` and `wrap`                                                                                                                      | Takes an owner wrap (above) from the owner's devices, signed by the room's key and, when it is for a person, for the room's owner (`bad-document` otherwise). Keeps one for each key a wrap is for, a later one in place of the earlier, counts its bytes in the room's, and sends it to the owner's other connections that follow the room. Its `ack` carries `n` 0, since it has no place in a log.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `ping`                                                                                                                                                             | Answers `pong`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |

The relay sends a follower `control` (with `n`, `mark`, and `records`, the number of the room's last
record when it was stored), `caught-up`, `record` (with `n`, `mark`, `envelope`, `bytes` and `covers` for a
checkpoint), `presence`, `knock`, `turned-away`, `owner-wrap` (to the owner's devices alone) and `needs-wrap`. A former member acts on the removal or the leave it is
handed, and reads from the grants which of its stays ended, which it checks as any control document, and never on `not-allowed` alone. An owner who stops sharing a node
puts a removal for every other member, each with the next number of the node's key, and no epoch after them: nothing
is written in the room again. A device that left a room, or stopped sharing one, keeps the documents it signed until
the relay answers each, and puts them with no follow. It keeps them after that too, each with the mark
of its `ack`, and says them again when the relay turns out to have lost them (below). The relay sends `granted`, with the
`room`, its `node` and its `owner`, to a person's devices for each room whose owner named
that person a member: after their welcome, and at the wrap for the person's own key to those
that don't follow the room yet. An owner's devices are sent it after their welcome for each of their own rooms that has
another member, which is how they hear that a relay lost the end of a sharing. It brings nothing in: Aleph takes it as a reason to read the person's inbox at once ([instance-api.md](instance-api.md), What Aleph does with an inbox), where the invitation to that room is. A `needs-wrap` names, by the
statement its person signed, each connected member's device that follows the room and has no
wrap of the current epoch's key, and every follower hears it, so that a device that holds the
key wraps it for them (D26). The relay sends it when a device follows and when a control
document is added. A member's Aleph makes that wrap for someone whom the owner gave the key:
by a wrap for their person key, or by a link answer of that epoch for the link that signed a
join of theirs. So someone who came by the link reads the node on their other computers too
while the owner's are off.

**`caught-up`** is `{ "type": "caught-up", "room": "…", "control": { "n": 9, "mark": "…" }, "record": { "n": 41, "mark": "…" } }`,
where `control` and `record` are the last of each that the room holds (`n` 0 and `mark` null for none). The relay sends it once for each
`follow` it allows, after the last control document that follow replays and before the first
record, and alone when the device held every control document already. A room's log is
replayed in the order it was stored, so someone removed and named again is sent the removal
first: before `caught-up` a device holds a part of the log, and after it the whole. A
member's Aleph judges its person's place in the roster only after it (The roster, above),
and sends neither a record nor an accept before it. Each `control` that arrives later is
one new document, judged as it comes. The message is the relay's word and carries no
signature. A relay that sends it early, or that keeps a document back, delays what a member
learns and can't make a member of anyone, since every document is checked by its own
signature.

The person who may open a room is one in the operator's list of keys, anyone
when the operator says `open`, or a person who holds a name on the instance the relay is in.
The limits, unless the operator sets others:

| Limit                                           | Unless set | Refusal                |
| ----------------------------------------------- | ---------- | ---------------------- |
| One record's sealed bytes                       | 1 MiB      | `record-too-large`     |
| One checkpoint's sealed bytes                   | 16 MiB     | `checkpoint-too-large` |
| All one room holds                              | 64 MiB     | `room-full`            |
| People the owner named in a room                | 64         | `too-many-members`     |
| People who ever joined by one opening of a link | 500        | `too-many-joined`      |
| Requests to join waiting for a room             | 16         | `too-many-knocks`      |
| One request to join, or one answer              | 4 KiB      | `knock-too-large`      |
| Rooms of one owner                              | 100        | `too-many-rooms`       |

The number of people by one link was measured on 2027-01-02, on a laptop with an M-series
processor. At 500, a join takes the relay 10 ms, and reading the whole log for the first time
after a start 80 ms. A new key for everyone takes the owner's computer about 270 ms to seal, and
445 KB of the room, which holds about 145 of them. At 2,000, a new key takes over a second and
1.8 MB, and a room holds 36. So an operator who raises the limit raises the room's with it. The
relay remembers which signatures of a log passed, so that a join has only its own checked.

The other refusals are `unknown-room`, `room-exists`, `not-allowed`, `not-editor`,
`bad-document`, `bad-hello`, `bad-protocol`, `no-hello`, `bad-covers`, `no-knock`, `stale-epoch`,
`stale-turn`, `more-joined`, `already-member`,
`unknown-epoch`, `malformed`, `internal`, and the reasons of the change's check in
[signed-block.md](signed-block.md). A handler that fails on a message answers `internal` with
the request's `id`. The relay writes a record, a control document, a wrap or an owner wrap to disk before it
acknowledges it, and nothing that a restart would lose is held in memory.

### What the relay takes of a link

| The document                                      | When the relay takes it                                                                                                    | Refusal           |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| An audience, from a device of the owner           | Its `after` is the turn of the audience that holds, 0 for none                                                             | `stale-turn`      |
|                                                   | With `joins`, the log holds no more link joins than that                                                                   | `more-joined`     |
| A link join, from a device of the person it names | The person is no member                                                                                                    | `already-member`  |
|                                                   | The audience that holds is `link-edit`                                                                                     | `not-allowed`     |
|                                                   | Its `turn` is that audience's                                                                                              | `stale-turn`      |
|                                                   | `link_sig` verifies under that audience's link                                                                             | `bad-document`    |
|                                                   | Fewer joins name that turn than the limit, those that ended counted too                                                    | `too-many-joined` |
|                                                   | The roster counts the person a member with it, so nobody comes back by an opening that a removal or a leave ended for them | `not-allowed`     |
| A link answer, from a device of the owner         | It counts for the audience that holds (The link's answer, above)                                                           | `stale-turn`      |
| A grant to someone who is in by the link          | It has `changes`, the number they came in at                                                                               | `already-member`  |

- **Two of the owner's computers that decide at once.** The first holds. The other hears it, and
  its Aleph looks again at what it wanted to say.
- **`joins`** is how many link joins of the log the owner's computer had heard when it signed the
  audience. A refusal lets it show who came in meanwhile. Signed again, the audience goes without
  `joins`, so nobody can hold up a closing by joining over and over.
- **A grant refused as `already-member`** is signed again with `changes`, by a computer that has
  heard of the join by then.
- **The last part of a room** is for the owner's devices: one checkpoint and 1 MiB, and never more
  than half the room. Everyone else is answered `room-full` before it. So a full room never stops
  the owner from closing a link and changing the key.
- **After the relay was put back to an older copy** it takes back every audience, whatever its
  turn, since the roster orders them. It takes back a join while an audience it holds makes that
  join valid, and an answer that counts for the audience that holds.

### A relay put back to an older copy

An operator may put the relay's file back to a copy made earlier. The relay then counts on
from where the copy ends, and gives out again numbers that devices have already heard for
something else. Every member holds the whole node, so the members' devices bring back what
the relay lost, and the relay only says that something is missing.

**A mark** is 16 random bytes as 32 lowercase hex characters. The relay draws one for each
control document, record and checkpoint it stores, sends it with the number, and answers it in
the `ack`. The `mark` of an `ack` is null for what has no place in the two logs: an owner
wrap, a request to join, an answer to one, and a `put-back`. A device keeps the mark of the
last control document and of the last record it heard, and shows both when it follows. Two
equal marks at one number mean that one store gave both, so all that came before is the same
on both sides.

**The relay judges a follow** by each of the two numbers:

| The device's number                                     | What the relay concludes                       |
| ------------------------------------------------------- | ---------------------------------------------- |
| 0, or its mark is null                                  | Nothing                                        |
| Above the room's last                                   | The relay went back                            |
| One the relay holds a mark for                          | The relay went back, when the marks differ     |
| One whose record a checkpoint replaced, so no mark left | Nothing. The device looks at what it is handed |

When the relay went back by either number, it sends `{ "type": "went-back", "room": "…" }` and then both logs
from the start, as to a device that holds nothing. A device whose person it no longer counts as a member is sent
`went-back`, the grants and endings about that person from the start, and the refusal.

**A device also finds it alone** in two ways, and then follows from the start by itself, with zeros and no marks:

- `caught-up` names fewer records than the last one of its own that the relay acknowledged, or another mark at that
  number.
- It is handed a checkpoint that covers every record it heard and sent, and the snapshot lacks operations that went
  into those records.

**What the device then does.** It keeps its rows and its keys, sets aside the control documents it held, and
takes the room from the start. The roster is read over both logs together, so nobody's place is judged by what the relay forgot.

1. After `caught-up` it sends in `put-back` the documents the relay lacks: first those the node's key signed, by their
   numbers with the ones about its own person ahead of them, and then the rest in the order they were held.
2. After the last record `caught-up` named, it compares what the room's records hold with its own changes, and sends
   those of its own that the room lacks as new records.
3. When its document still holds something the room lacks, which another member wrote, it writes a checkpoint at once if its person
   may edit. A relay hands its newest checkpoint to every device that hasn't heard that one, whatever else the device
   heard, so these changes reach everyone.

When the log it is handed names another document for an epoch it holds a key of, another of the owner's devices started
that epoch again after the restore. The one in the log stands. The device drops the other with its key, and what was
written under that key goes into the room again under the key that stands.

**What `put-back` takes.** The relay reads the documents in the order sent. It takes each one that passes its
check and that the log lacks by its bytes, whoever signed it and whoever brings it, because the signature says who
decided. An epoch is taken as the one after the room's own, and a wrap or an accept from a member. A room's open is never
taken this way. The relay passes over the rest in silence. The device's person has to be a member once these documents are counted,
so a person whose own grant was lost brings it back (`not-allowed` otherwise, and nothing is stored). The limit on
members refuses nothing here, and the limit on a room's bytes does (`room-full`). Each document taken goes to every follower, the sender
included, as a new one does.

**A refusal after a restore.** A device refused with `not-allowed` or `unknown-room` that holds the room's log sends
what it holds once for each connection, and follows again. The owner's device opens an unknown room again with the open it
holds. A device that left the room, or stopped sharing it, says so again when the relay's `granted`
names that room. A request to join is sent again at each connection until it is answered.

### The parts of a long message

No frame holds more than 262,144 bytes (256 KiB), either way. A message whose text is
longer goes as parts, each a frame of its own:

```json
{ "type": "part", "n": 0, "of": 3, "data": "{\"type\":\"record\",\"room\":\"47f1" }
```

`data` is a stretch of the message's text, `n` numbers the parts from 0 and `of` says
how many there are. A sender cuts between characters, never inside a surrogate pair,
and sends the parts of one message in order with no part of another between them. The
receiver joins the `data` of all of them and reads the result as the message. A
message sent in parts is never a `part` itself. Parts wrap the message's text, so a
record's envelope and sealed bytes are the same however they travel.

- A part numbered 0 starts a message, and whatever was held of another goes.
- The relay answers each part it takes with `{ "type": "part-ack", "n": … }`, so a
  device that is sending hears the line. A part before the hello is refused
  (`no-hello`).
- The relay holds a message half received for 60 seconds after its last part, then
  drops it. A part of a message no longer held, or one out of turn, is not
  acknowledged, and the device sends the whole message again.
- A device that receives a part out of turn drops the line. Its next `follow` asks for
  the record again.
- The relay closes the connection (code 1009) on a frame over 256 KiB, and on a message
  in parts longer than four thirds of its checkpoint limit plus 64 KiB.

### The heartbeat

A device sends `{ "type": "ping" }` when it has received no frame for 15 seconds on a
line the relay welcomed, and the relay answers `{ "type": "pong" }` at once. A device
that receives no frame of any kind in the 10 seconds after its `ping` gives the line up
and connects again. Parts keep a `pong` from waiting behind more than 256 KiB, and a
line of about 85 kbit/s or more brings a frame within those 25 seconds.

## Where a computer keeps a room

A computer keeps each room it knows in its index, in `shared_rooms`, one row a node. That row is
the computer's own. The person's other computers learn of a node from two tables the workspace's
document carries as settings rows, `shared_stays` and `shared_stays_ended`, and a take writes the
row from them. A Rebuild Index keeps all three.

A stay is one membership of the person in the node, named by the number of the grant that began it.
A change of role keeps the stay, and a grant that follows a removal or a leave begins a new one. The
person's own node has stay 0, the number of the room's open.

| Table                                          | What it holds                                                                                 |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `shared_rooms` (this computer's own)           | The room and the stay this computer holds or follows for the node.                            |
| `shared_stays` (carried by the document)       | One row for each stay the person holds: they accepted it, or for stay 0 they shared the node. |
| `shared_stays_ended` (carried by the document) | One row for each stay that ended for the person, a mark.                                      |

`shared_rooms` has these columns:

| Column      | What it holds                                                                                                                                             |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `node_id`   | The node's id, the row's key.                                                                                                                             |
| `room`      | The room's key, which names it at the relay.                                                                                                              |
| `relay`     | The relay's address.                                                                                                                                      |
| `opened_at` | When the room was opened, as its open document gives it.                                                                                                  |
| `owner`     | The owner's person key, a public key in hex, or null where this computer doesn't know it yet.                                                             |
| `theirs`    | 1 when someone else shared the node with this person, and 0 when this person shares it.                                                                   |
| `stay`      | The number of the grant that began the membership this computer holds (migration v80; `docs/plans/accepted-stay.md`), and 0 for a node the person shares. |

`shared_stays` (migration v81) is keyed by `node_id`, `room` and `stay`, and holds `relay`,
`opened_at`, `owner` and `theirs` as `shared_rooms` does. `shared_stays_ended` has the same key and
one column, `by_choice`, which is 1 when the person chose the ending (a leave, or their own stop)
and 0 when someone took them out. The room is part of the key because a stop followed by a new
share opens a new room, whose grants start at 1 again. Rows of two stays therefore never meet under
one key, so the document's rule that the last writer of a row wins can't set one stay against
another.

Only a mark ends a stay on another computer. A stay's row missing from the document ends nothing.
An ending writes its mark in the write that marks the node ended, before the copy is made, and the
room's row leaves with the copy. Marks stay for good, with one exception: the Undo of a stop
deletes the owner's mark of stay 0, on the computer that made the stop, while its notice shows.

A take reads the stays and marks of each node it names. The node's current stay is the one that no
mark ends, of the room opened last, and in that room the highest number. Then:

| The index holds      | The document says                                                              | The take does                                                                                                  |
| -------------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| No room for the node | A current stay                                                                 | Writes the room's row from it, and adopts the node.                                                            |
| A room and stay      | A mark for that stay, and a current stay of the same room with a higher number | Moves the row's stay. Nothing ends.                                                                            |
| A room and stay      | A mark for that stay, and no such later stay                                   | Marks someone else's node ended. Takes the person's own node home, then writes a current stay in another room. |
| A room and stay      | No mark for it, and a current stay of the same room with a higher number       | Moves the row's stay.                                                                                          |
| A room and stay      | The same stay                                                                  | Writes the columns that differ.                                                                                |
| A room and stay      | Nothing about it                                                               | Nothing.                                                                                                       |

The copy of a node that ends takes its ids from the stay the room's row holds. A computer that
holds the row of a marked node and no document of it therefore makes the copy by itself, with no
word from the relay.

The index also keeps `shared_trash_waiting` (migration v86; `docs/plans/trashed-shared-row.md`), this
computer's own and never in the document. While the person hasn't placed a node someone else shared, no
file holds its rows in their Trash, so a Rebuild Index carries them here until the node's rows are in the
index again. It is keyed by `node_id` and `root_id`, the row at the Trash's root, and `entry` holds the
rows as JSON.

The document also carries `shared_taken_out` (migration v85; `docs/plans/moved-out-row.md` and
`docs/plans/taken-out-marks.md`), which holds the rows the person moved out of a shared node, and the
rows of someone else's node they deleted for good from their Trash. It is synced between the person's own computers and is never part of a node's document, so the other
members don't see it. A Rebuild Index keeps it too. It is keyed by `node_id`, `block_id` and `id`:

| Column     | What it holds                                                                                                                |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `node_id`  | The shared node the row left.                                                                                                |
| `block_id` | The moved row's old id. The rows under it have no entry of their own.                                                        |
| `id`       | One take-out's entry. Each take-out of a row writes a new one.                                                               |
| `taken_at` | When the move took the row out, in milliseconds.                                                                             |
| `point`    | The node's document version after the drop, as Loro frontiers in JSON. It is empty until a computer of the person stamps it. |

A row in the table means that the row with that id left that node on this person's computers, which
gave it a new id. Each of them therefore deletes the later copies of the old row that the node's
changes leave behind. When the node's document drops the row, the computer deletes it with the rows
under it, and they go to no Trash. A row that a computer already sent to the Trash is deleted from
the Trash for good. An entry is stale, and a computer deletes it, when the node's document includes
its `point` and holds a record of the row again, because the row then came back into the node after
it left. An Undo of the move clears every entry of the row. A restore from the Trash writes no entry.

`owner` and `theirs` (migration v77; `docs/plans/network-1-people.md`, 1b.1) are the same on
every computer of the person. A room the row names is followed unasked, a room someone other than
its known owner opened for the node's block brings nothing in (`againstHeld`), and a node with
`theirs` set reaches the person's files only while they place it. What else is each computer's own
stays in `shared_nodes`: its role in the node and whether it holds the node's document.

A node placed in the person's outline also has a manifest in the folder,
`.aleph/shared/<node>.json`, which holds `v` (1), `node`, `relay`, `opened_at` and `stay`. The save
lands it in the same list of renames as the node's file and the line that places it, and
removes it with the file when the last place goes.

## The test vectors

`packages/shared/fixtures/shared-node-vectors.json` holds the cases, made from fixed
texts. Its parties are those of `signed-block-vectors.json`: Ana (`ana`) owns the shared
node whose key is `bookshops`, Bea is a member and Cai a stranger. A party's seed is the
SHA-256 of its `seed_text`. Every other secret a case needs is the SHA-256 of a text in
`texts`: `epoch0` and `epoch1` are content keys, and `invitation` and `other` are
invitations' secrets. The boxes and seals were made with fixed nonces and one-time keys,
and each invitation of an inbox with a fixed key of its own. The file holds none of
them: the seed of the party that opens a case is all a reader needs.

| Member          | What a second implementation does with it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `conversions`   | For each party, compares the conversion of its public key with `x25519_public`, and the X25519 secret of its seed with `x25519_scalar`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `documents`     | Runs the check of a control document on `doc`, for `room`, with `removals`, and compares the verdict and, for a case that passes, `purpose` and `person`. The cases hold an accept, a grant with no number, an open numbered 1 and a grant numbered 0.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `rosters`       | Works out the roster of `controls` for `room`, with `removals`, and compares it with `expect`, null for none: each member's `role`, `seq`, `since` and `accepted`, and the roster's own `seq`. The cases hold two statements of one second, a number repeated, a lower number signed at a later time, someone removed and named again (the roster a member judges after `caught-up`), a leave and the grant after it, and each rule of an accept, an audience said, taken back, said twice at one turn and forged, and a join: valid, early, by a link that only views, by another link, ended by a closing, a removal and a leave, kept by a reset and not, named later, and someone named to view who may edit while the link may.                                                                                                                                                                                                                                                                                                        |
| `links`         | Works out link `number` of the node `bookshops` from its seed: the text after the `#` is `part`, and the link's public key is `public`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `link_answers`  | Works out the roster of `controls` and finds the answer that holds: `expect` is its `seq`, null for none. Its box opens, with the key of its kind, to the SHA-256 of `box_text`, and with the other key to nothing.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `link_releases` | Checks the release in `sealed`, which is base64, against `open` and `answer` with link number 1 of `bookshops`, and compares the verdict and, for a case that passes, the `content` of each block with `blocks`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `link_readings` | Checks `given`, which a relay answered, against the open and the answer in `kept` with link number 1 of `bookshops`, and compares the verdict and, for a case that passes, the `content` of each block with `blocks` and the card's name with `card_name`, null for none.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `wraps`         | Opens `wrap` with the seed of the party `opener`, and compares the bytes with the SHA-256 of `expect_text`, or expects nothing to open where it is null.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `joins`         | Runs the request's check on `request` against `invitation`, whose secret is the SHA-256 of `invitation_text`, and compares the verdict and, for a case that passes, `person` and `card_name`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `answers`       | Runs the answer's check on `answer` for `room`, compares the verdict and, for a case that passes, `person` and `reason`, then opens its card with the seed of the party `opener` and compares the name with `card_name`, null where none opens.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `records`       | Runs the record's check on `signed` with the bytes of `sealed_hex`, against `roster` with `removals`, then opens it with the SHA-256 of `content_text`, and compares the verdict and, for a case that passes, `bytes_hex`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `hellos`        | Runs the hello's check on `hello` for `challenge` and `relay`, with `removals`, and compares the verdict and, for a case that passes, `person`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `owner_wraps`   | Runs the owner wrap's check on `wrap` for `room`, and compares the verdict and, for a case that passes, `to`. Then, whatever the verdict, opens its box with the seed of the party `opener` for `aleph-owner-wrap-v1`, and expects the seed of the party `bookshops` where `opens` is true and nothing where it is false: a box made for another key, one that holds other bytes, and one made for `aleph-wrap-v1` all give nothing.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `invitations`   | Runs the invitation's check on `invitation` for the inbox of the party `inbox`, with `removals`, and compares the verdict and, for a case that passes, `from`, `handle`, `domain` and `room`. Then, for a case that passes, opens it with the seed of the party `opener` and compares the verdict with `opens` and, where that is `ok`, the opened `relay`, `node`, `role`, `title`, `cut` and `card_name`. Bea's laptop (`bea-laptop`) is her second computer, which holds its own key and none of Bea's. The cases hold an invitation that Bea's seed opens and her laptop's seed opens too, one made before the laptop was approved (`no-wrap` for the laptop), Cai's seed (`no-wrap`), 17 wraps and 18, two wraps for one key, no wrap for Bea's own key, wraps made as a content key's are, a wrap that names Bea's key over a box made for Cai's, a title of 235 characters that a reader cleans and cuts, a box of exactly 4,096 bytes and one of 4,097, a relay's address that carries a query, and a card that isn't the sender's. |

A second implementation checks the signatures and opens the boxes in the file. It
doesn't have to produce the same ones.

`caught-up` has no member of its own: it carries no signature, and what a member reads
after it is a roster, which `rosters` holds.

## Not yet

- **Opening a node by its link.** The documents, the roster's rules and the relay's are here.
  An instance serves a link's answer and release, Aleph keeps both and the reading copy in step for
  a node that has a link, and the instance's page opens it. Nothing in the app makes a link or opens
  one yet (`docs/plans/network-2-links.md`, 2b, steps 5 and 6).
- **The phone's use of the inbox.** The desktop leaves invitations and reads its
  person's inbox ([instance-api.md](instance-api.md), What Aleph does with an inbox).
  The phone app does neither yet.
- **An accept another computer finishes.** An accept on a computer that holds its own key
  alone waits for a computer of the sender's that is on. The note's `yes` is there for the
  person's other computers to finish it, and nothing writes or reads it yet.
- **A computer the person's instance hasn't seen.** `readDevices` lists the computers
  that signed something the instance kept for the person, such as a block or a claim of
  a name. A computer that has only read its inbox isn't in the list, so a sender makes
  no wrap for it.
- **Taking a decline back.** A decline is kept on the computer that said it and writes
  nothing (`docs/plans/network-1-people.md`, What it taught, item 12).
- **A publish grant's removal (SN7)** and the owner passing the node's key to another
  member (SN4).
- **Taking the node's key back from a computer the owner removed.** It needs a new key for
  the node, and the room is named by its key (SN4, with the owner passing the node on).
- **Finding one's rooms with no workspace folder.** A computer learns of a room from its
  person's other computers, through the workspace's document, or from the node's manifest
  in the folder (`.aleph/shared/<node>.json`), which is that document's copy of the room. A
  recovery sheet typed where no copy of the folder is has no way yet to ask a relay which
  rooms its person owns.
