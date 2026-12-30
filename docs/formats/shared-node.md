# The shared node

What a shared node is on the wire: its keys, the documents its room's control log
holds, the roster those documents leave, the sealed box that carries a content key to
each member, the sealed record that carries Loro's bytes, the request to join by an
invitation, the wrap that carries the node's own key to its owner's computers, and a
device's hello to a relay. It is written so that someone can build a
second implementation from this text, together with [identity.md](identity.md), which
holds the keys, the statements, the removals and the signing rule, and
[signed-block.md](signed-block.md), which holds the canonical form and a change's
envelope.

The first implementation is `packages/identity` (`box.ts`, `shared-node.ts`,
`sealed-change.ts`), which this document calls the reference code. The types are in
`packages/shared/src/types/shared-node.ts` and `types/relay.ts`, and the shape checks
that need no key are in `packages/shared/src/relay-format.ts`, with the cutting of a long
message in `relay-parts.ts`. The relay that carries
a room is `packages/relay`. The plan that made these choices is
`docs/plans/shared-node.md`, whose decisions are cited here as D20 to D33.

Every example here is invented and comes from the test vectors, so its keys and
signatures are real.

## The keys

| Key                               | What it is                                                                                                                       | Who holds it                                                                                                                                                                    |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The node's key                    | An ed25519 key pair made when a node is first shared (D22). Its public half, as 64 lowercase hex characters, is the room's name. | The owner, the person who shared the node (D23): the computer that shared it, and each computer of the owner's that opened an owner wrap (The node's key for its owner, below). |
| A person's key and a device's key | The keys of [identity.md](identity.md).                                                                                          | Each person and each computer.                                                                                                                                                  |
| A content key                     | 32 random bytes, one for each epoch. Epoch 0 starts with the room, and each epoch document starts the next (D27).                | Every member, through a wrap of it for their person key and for each of their devices (D25).                                                                                    |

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
never used twice with one nonce: a wrap's key is used once, and a record's key belongs
to one device, which draws its nonce at random.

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

A room's control log holds six kinds of document, numbered by the relay in the order it
stored them. Four are statements of the node's key, with
`{ v, purpose, issuer, …, issued_at, sig }`, where `issuer` is the node's key and `sig`
its signature, under the signing rule of [identity.md](identity.md), of every field but
`sig`. Two are signed by a member's device, as `{ <body>, sig, signer }`, where `signer`
is the device's proof and the body names the room.

| Document       | Purpose          | Signed by                                                    | Fields beside the common ones                                                                                                 | Says                                                       |
| -------------- | ---------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Room open      | `room-open`      | the node's key                                               | `subject`, the owner's person key; `node`, the shared node's block id                                                         | This room is open, for this node, and this person owns it. |
| Member grant   | `member-grant`   | the node's key                                               | `subject`, a person key; `role`, `edit` or `view`                                                                             | This person is a member, with this role.                   |
| Member removal | `member-removal` | the node's key                                               | `subject`, a person key                                                                                                       | This person is no longer a member.                         |
| Epoch          | `epoch`          | the node's key                                               | `epoch`, an integer from 1 (no `subject`)                                                                                     | A new content key starts here.                             |
| Leave          | `member-leave`   | a device of the person leaving                               | `leave: { v, room, person, left_at }`                                                                                         | This person leaves the room.                               |
| Wrap           | `wrap`           | the owner's device, or any member's that holds the key (D26) | `wrap: { v, room, to, kind, epoch, box }`, where `kind` is `person` or `device` and `box` is the box above in standard base64 | Here is epoch `epoch`'s content key, for the key `to`.     |

The node's key signed this grant, which makes Bea a member who can edit:

```json
{
  "v": 1,
  "purpose": "member-grant",
  "subject": "1afea65b22d7384e860438900729145b3512413ea610f9b3ad213997962bcbf4",
  "role": "edit",
  "issuer": "47f19c6a447db2b21f216b5a04e6e9c792f23d80757eb5b2d17f6d7b0122c081",
  "issued_at": "2026-12-23T10:05:00Z",
  "sig": "537e0f5fb123907d0da759b64f23300814ffc8a72870186ccd0471c62c2a622e43345f165cd28e6beb7a5ba7cba7dcf6ec3be542cb5e12486a4667745bf2700c"
}
```

A device never signs under `room-open`, `member-grant`, `member-removal`, `epoch`,
`join-answer` (the answer to a request to join, below) or `owner-wrap` (the node's key for
its owner, below), and a reader refuses a device's
signature under any of them, as it refuses one under the person's purposes. A device signs `member-leave`, `wrap`, `join-request` and
`relay-hello`. The HMAC of a request to join is made for `join-request-proof`, which is
reserved too.

### The check of a control document

The check takes the document, the room it is asked about and the removals the reader
knows. It runs in this order, and the first step that fails gives the answer.

1. The shape is a control document's, as `relay-format.ts` writes one (`malformed`).
2. The room the document names (its `issuer`, or its body's `room`) is the room asked
   about (`wrong-room`).
3. For a document of the node's key, the signature verifies under the room's key for the
   document's purpose (`bad-signature`).
4. For a leave or a wrap, the device's signature is checked against its proof as in step
   4 of a block's check in [signed-block.md](signed-block.md), with the purpose
   `member-leave` or `wrap` (`bad-statement`, `wrong-device`, `bad-signature`,
   `removed`), and a leave's `person` is the person who vouches for the device
   (`wrong-person`).

A document that passes answers with its purpose and, for a leave or a wrap, the person
and the device that signed it. Whether that person is a member is the roster's to say.

## The roster (D24)

The roster is what a room's control log says about its members, read in the relay's
order. A reader works it out again at the place of each record, from the control
documents numbered before it.

1. The first document is a room open of the room that passes its check, or the room has
   no roster. Its `subject` is the owner, a member with `edit` from the open's
   `issued_at`. A second open changes nothing.
2. Every grant, removal and leave that passes its check is a claim about one person at
   one time: a grant's and a removal's `issued_at`, a leave's `left_at`. For each
   person, the claim with the latest time holds.
3. At one time, a removal or a leave holds over a grant, and of two grants `view` holds
   over `edit`. The roster is then the same in every order of the documents.
4. A person whose holding claim is a grant is a member, with its role and, as `since`,
   its time. A person whose holding claim is a removal or a leave is not.
5. The epoch is the highest an epoch document started, or 0.

The members are listed owner first, then by `since`, then by key. A device removal makes
every signature of its device count for nothing, a leave's among them, so a leave signed
by a device that was removed afterwards no longer ends its person's membership.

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
checkpoint, since a relay serves a checkpoint only to a follower whose last record is
below the number the checkpoint covers.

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

1. The relay sends `challenge`.
2. The device sends `hello` (The hello, above).
3. The relay sends `welcome`, with the `person` and `device` it took from the hello and the
   `limits` it holds rooms to. Any other message before the hello is refused (`no-hello`),
   and a hello that fails closes the connection (code 1008).

A connection then follows any number of rooms. Bytes travel in standard base64. A request
carries `id`, the sender's own number, and the relay answers it with `ack` (with `n`, the
number it gave what it stored) or with `error` (with `code` and one English sentence for a
developer). A request with no answer when the line drops is sent again after the next
welcome, and a record sent twice is taken twice and reads the same.

| A device sends                                                                                   | What the relay does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `open` with `id`, `room` and `control`, the room's open                                          | Stores it when the open is signed by the room's key and names the sender's person as owner, the person may open rooms here (below), no room of that name is open and the owner holds fewer rooms than the limit.                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `follow` with `room`, and `control` and `record`, the last numbers the device holds (0 for none) | For a member's device: sends the control documents after `control`, then the records after `record`. A device whose `record` is below what the room's checkpoint covers gets the checkpoint, in its place by number, and the records after the ones it covers. A `caught-up` follows, once everything stored was sent. The owner's devices are then sent each waiting `knock` and each `owner-wrap` the room holds. For anyone else: `not-allowed`, followed by `turned-away` when the owner answered that person. Someone who was a member is first sent, as `control`, each removal about them and each leave of theirs after `control`. |
| `put-control` with `id`, `room` and `control`                                                    | Stores a grant, a removal, an epoch, a leave or a wrap that passes its check. A document the node's key signs is taken from the owner's devices alone, and a leave or a wrap from a member's own. An epoch is the one after the room's own (`stale-epoch` otherwise), so of two started at once the first holds. A grant drops the person's waiting knock. After a removal or a leave, the former member's connections stop following.                                                                                                                                                                                                     |
| `put-record` with `id`, `room`, `envelope`, `bytes` and, for a checkpoint, `covers`              | Stores a record signed by the sending device whose author has `edit` at the room's epoch (A record, above). A checkpoint says the number of the last record it `covers`, which lies between what the room's checkpoint covers and the room's last record (`bad-covers` otherwise), and the relay drops the records it covers and the checkpoint before it in the same write.                                                                                                                                                                                                                                                               |
| `presence` with `room`, `epoch` and `bytes`                                                      | Passes it to the room's other connections with the sender's `device`, and keeps nothing. The sender follows the room, and the bytes are held to a record's limit.                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `knock` with `id`, `room` and `request`                                                          | Keeps a request to join from a device that isn't a member's, at most one waiting for each person, and hands it to the owner's devices. A new one replaces the person's waiting knock. A knock lapses after seven days. One that names the invitation the owner turned this person away from is answered with `turned-away` and not kept.                                                                                                                                                                                                                                                                                                   |
| `turn-away` with `id`, `room` and `answer`                                                       | Takes the owner's answer (above) from the owner's devices, for a knock that waits from that person with that invitation (`no-knock` otherwise), keeps it in the knock's place for seven days and sends it to that person's connections.                                                                                                                                                                                                                                                                                                                                                                                                    |
| `put-owner-wrap` with `id`, `room` and `wrap`                                                    | Takes an owner wrap (above) from the owner's devices, signed by the room's key and, when it is for a person, for the room's owner (`bad-document` otherwise). Keeps one for each key a wrap is for, a later one in place of the earlier, counts its bytes in the room's, and sends it to the owner's other connections that follow the room. Its `ack` carries `n` 0, since it has no place in a log.                                                                                                                                                                                                                                      |
| `ping`                                                                                           | Answers `pong`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

The relay sends a follower `control` (with `n`, and `records`, the number of the room's last
record when it was stored), `record` (with `n`, `envelope`, `bytes` and `covers` for a
checkpoint), `caught-up`, `presence`, `knock`, `turned-away`, `owner-wrap` (to the owner's devices alone) and `needs-wrap`. A device reads whether its
person is still a member only after `caught-up`: before it, the log it is replaying may hold a removal that a later
grant took back. A former member acts on the removal or the leave it is handed, which it checks as any control
document, and never on `not-allowed` alone. An owner who stops sharing a node puts a removal for every other member
and no epoch after them: nothing is written in the room again. A device that left a room, or stopped sharing one,
keeps the documents it signed until the relay answers each, and puts them with no follow. The relay sends `granted`, with the
`room`, its `node` and its `owner`, to a person's devices for each room whose owner named
that person a member: after their welcome, and at the wrap for the person's own key to those
that don't follow the room yet. It is how a node shared with a handle reaches someone who
never asked for it. A `needs-wrap` names, by the
statement its person signed, each connected member's device that follows the room and has no
wrap of the current epoch's key, and every follower hears it, so that a device that holds the
key wraps it for them (D26). The relay sends it when a device follows and when a control
document is added.

The person who may open a room is one in the operator's list (`ALEPH_RELAY_KEYS`), anyone
when the operator says `open`, or a person who holds a name on the instance the relay is in.
The limits, unless the operator sets others:

| Limit                               | Unless set | Refusal                |
| ----------------------------------- | ---------- | ---------------------- |
| One record's sealed bytes           | 1 MiB      | `record-too-large`     |
| One checkpoint's sealed bytes       | 16 MiB     | `checkpoint-too-large` |
| All one room holds                  | 64 MiB     | `room-full`            |
| Members of a room                   | 64         | `too-many-members`     |
| Requests to join waiting for a room | 16         | `too-many-knocks`      |
| One request to join, or one answer  | 4 KiB      | `knock-too-large`      |
| Rooms of one owner                  | 100        | `too-many-rooms`       |

The other refusals are `unknown-room`, `room-exists`, `not-allowed`, `not-editor`,
`bad-document`, `bad-hello`, `no-hello`, `bad-covers`, `no-knock`, `stale-epoch`,
`unknown-epoch`, `malformed`, `internal`, and the reasons of the change's check in
[signed-block.md](signed-block.md). A handler that fails on a message answers `internal` with
the request's `id`. The relay writes a record, a control document, a wrap or an owner wrap to disk before it
acknowledges it, and nothing that a restart would lose is held in memory.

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

## The test vectors

`packages/shared/fixtures/shared-node-vectors.json` holds the cases, made from fixed
texts. Its parties are those of `signed-block-vectors.json`: Ana (`ana`) owns the shared
node whose key is `bookshops`, Bea is a member and Cai a stranger. A party's seed is the
SHA-256 of its `seed_text`. Every other secret a case needs is the SHA-256 of a text in
`texts`: `epoch0` and `epoch1` are content keys, and `invitation` and `other` are
invitations' secrets. The boxes and seals were made with fixed nonces and one-time keys,
which the file doesn't hold.

| Member        | What a second implementation does with it                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `conversions` | For each party, compares the conversion of its public key with `x25519_public`, and the X25519 secret of its seed with `x25519_scalar`.                                                                                                                                                                                                                                                                                              |
| `documents`   | Runs the check of a control document on `doc`, for `room`, with `removals`, and compares the verdict and, for a case that passes, `purpose` and `person`.                                                                                                                                                                                                                                                                            |
| `rosters`     | Works out the roster of `controls` for `room`, with `removals`, and compares it with `expect`, null for none.                                                                                                                                                                                                                                                                                                                        |
| `wraps`       | Opens `wrap` with the seed of the party `opener`, and compares the bytes with the SHA-256 of `expect_text`, or expects nothing to open where it is null.                                                                                                                                                                                                                                                                             |
| `joins`       | Runs the request's check on `request` against `invitation`, whose secret is the SHA-256 of `invitation_text`, and compares the verdict and, for a case that passes, `person` and `card_name`.                                                                                                                                                                                                                                        |
| `answers`     | Runs the answer's check on `answer` for `room`, compares the verdict and, for a case that passes, `person` and `reason`, then opens its card with the seed of the party `opener` and compares the name with `card_name`, null where none opens.                                                                                                                                                                                      |
| `records`     | Runs the record's check on `signed` with the bytes of `sealed_hex`, against `roster` with `removals`, then opens it with the SHA-256 of `content_text`, and compares the verdict and, for a case that passes, `bytes_hex`.                                                                                                                                                                                                           |
| `hellos`      | Runs the hello's check on `hello` for `challenge` and `relay`, with `removals`, and compares the verdict and, for a case that passes, `person`.                                                                                                                                                                                                                                                                                      |
| `owner_wraps` | Runs the owner wrap's check on `wrap` for `room`, and compares the verdict and, for a case that passes, `to`. Then, whatever the verdict, opens its box with the seed of the party `opener` for `aleph-owner-wrap-v1`, and expects the seed of the party `bookshops` where `opens` is true and nothing where it is false: a box made for another key, one that holds other bytes, and one made for `aleph-wrap-v1` all give nothing. |

A second implementation checks the signatures and opens the boxes in the file. It
doesn't have to produce the same ones.

## Not yet

- **A publish grant's removal (SN7)** and the owner passing the node's key to another
  member (SN4).
- **Taking the node's key back from a computer the owner removed.** It needs a new key for
  the node, and the room is named by its key (SN4, with the owner passing the node on).
- **Finding one's rooms with no workspace folder.** A computer learns of a room from its
  person's other computers, through the workspace's document, or from the node's manifest
  in the folder (`.aleph/shared/<node>.json`), which is that document's copy of the room. A
  recovery sheet typed where no copy of the folder is has no way yet to ask a relay which
  rooms its person owns.
