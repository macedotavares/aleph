# Identity

How a person's identity is made, how it is written down, and what a signature
covers: the contract for N1 (`docs/plans/n1-identity.md`), written so that
another client, such as the phone app or an Emacs package, can read and write
the same documents from this text alone. The desktop is the first implementation
(`packages/identity`). The types are in `packages/shared/src/types/identity.ts`.

## The model

A person has one **person key**, an ed25519 key pair. Each computer has its own
**device key**, also ed25519. The person key signs a **statement** that names a
device key, and that statement is how others learn that the computer belongs to
the person. A removal is a second kind of statement, and it is permanent for the
device key it names. A removed computer that comes back makes a new key. A holder
statement is the third kind: it says that the device it names holds the person
key, because the identity was made on it or its recovery sheet was typed into it.
A removal of the device ends what its holder statement says.

Approvals, removals and holder statements are three sets that only grow. Any two
copies of the data merge by taking the union of each set, with no ordering rule.
The number of computers that hold the person key is the count of holder
statements whose device has no removal, and every computer of the person counts
the same once it has read the folder.

## Encodings

- A key and a signature are written in lowercase hexadecimal. A public key is 64
  characters and a signature is 128.
- Field names in every document are in snake_case.
- A time is ISO 8601 in UTC with whole seconds, for example `2026-12-23T10:15:00Z`.
- Every document has `v`, an integer, which is `1` today. A reader that meets a
  `v` it does not know ignores the document.

## The recovery sheet

The sheet is the person key's 32-byte seed written as 24 words of the BIP-39
English list. The words encode the seed itself. The second half of BIP-39, which
stretches a phrase into a 64-byte seed, is not used.

To write the words, append the first byte of the SHA-256 hash of the seed to the
seed. That gives 264 bits. Cut them into 24 groups of 11 bits, most significant
bit first, and read each group as an index into the list of 2048 words. To read a
sheet, do the same in reverse and compare the last byte with the hash of the
seed. A sheet whose check byte differs is refused.

For example, a seed of 32 zero bytes is the sheet `abandon` 23 times followed by
`art`.

A reader of typed text splits it on white space, commas and list numbers
(`3.` or `3)`), ignores letter case, and accepts a word whole or by its first
four or more letters when they match one word of the list alone.

## What a signature covers

A signature is made over these bytes, in UTF-8:

```
aleph-sig-v1
<purpose>
<canonical JSON of the body>
```

The three lines are joined by a newline character, with no newline after the
last. The purpose line stops a signature made for one kind of document from
passing as another. A purpose is a string of one line: a writer refuses any
other value, and a reader refuses a signature whose purpose is anything else,
such as a list or an object that would print as a purpose. The body is every field of the document except `sig`
(and except `proof` for the request's own proof, as the table lists), so a later version can add a field
with no new signing rule.

| Purpose                | Made with                     | Body                                       |
| ---------------------- | ----------------------------- | ------------------------------------------ |
| `device`               | the person's key              | the statement without `sig`                |
| `device-removal`       | the person's key              | the statement without `sig`                |
| `device-holder`        | the person's key              | the statement without `sig`                |
| `device-request`       | the device's key              | the request without `sig`                  |
| `device-request-proof` | HMAC-SHA256 with the code key | the request without `proof` and `sig`      |
| `device-approval-seal` | HMAC-SHA256 with the code key | the whole device statement, `sig` included |

**Canonical JSON** follows RFC 8785. Keys are sorted by UTF-16 code unit. Numbers
are printed as ECMAScript prints them. Strings are escaped as `JSON.stringify`
escapes them. A writer refuses a number that is not finite, an `undefined`, a
function, a symbol, a bigint, an object that is not plain, and a string with a
lone surrogate.

**Keys.** An ed25519 private key is made from its 32-byte seed. In Node, that is
`crypto.createPrivateKey` over the PKCS8 DER prefix `302e020100300506032b657004220420`
followed by the seed. The public key is the last 32 bytes of the SPKI export,
whose prefix is `302a300506032b6570032100`. Signing is `crypto.sign(null, bytes, key)`
and checking is `crypto.verify(null, bytes, key, signature)`.

**The code key** is made from the four words a new computer shows. It is
PBKDF2-HMAC-SHA256 over the four words in lower case joined by single spaces,
with the salt `aleph-approval-v1`, a newline, and the device's public key in
hexadecimal, at 600,000 rounds, 32 bytes long. Every HMAC is compared in constant
time. The code key is used for the request's `proof` and the record's `seal`, and
for nothing else.

## The documents

**A statement** is `{ v, purpose, issuer, subject, issued_at, sig }`. `purpose` is
`device` for an approval, `device-removal` for a removal and `device-holder` for
a holder statement. `issuer` is the
person's public key, `subject` is the device's public key, and `sig` is the
issuer's signature. A statement has no device name and no expiry. It travels
inside signed documents, so a name would become public, and an expiry would stop
a person's old signatures from verifying.

Example, for the invented person Ana and her second computer:

```json
{
  "v": 1,
  "purpose": "device",
  "issuer": "<64 hex characters, Ana's public key>",
  "subject": "<64 hex characters, the new computer's public key>",
  "issued_at": "2026-12-23T10:15:00Z",
  "sig": "<128 hex characters>"
}
```

**A request** is what a new computer writes to ask for approval:
`{ v, device, name, platform, requested_at, proof, sig }`. `name` has at most 64
characters. `platform` is `mac`, `windows` or `linux`. `proof` is the HMAC of the
request, 64 hex characters. `sig` is made with the device's own key.

**A record** is what an approving computer writes back:
`{ v, statement, name, platform, seal }`. `statement` is a `device` statement.
`seal` is the HMAC of that statement under the code key, or `null` for the first
device of an identity, which no request made. The `name` and `platform` are
unsigned and for display only.

## Checking a signature made by a device

A signer attaches `{ device, statement }` to what it signed. To check, in this
order:

1. The statement's own signature verifies under its `issuer`, and its purpose is
   `device`. Otherwise the answer is `bad-statement`.
2. `statement.subject` equals `device`. Otherwise `wrong-device`.
3. The purpose is not one of the six in the table above, and the signature
   verifies under the device key. Otherwise `bad-signature`.
4. No removal that names this issuer and this device, and whose own signature
   verifies, is known. Otherwise `removed`.

A removal whose signature fails is ignored, because anyone can write a file. The
test never compares dates: a stolen computer can backdate what it signs, so a date
test would protect nothing.

The six purposes in the table belong to the format's own documents, and each of
those documents has its own rule for who signs it. A device never signs anything
else under one of them, so a reader refuses a device's signature under any of the
six, even when the signature itself verifies.

When all four hold, the signature belongs to the person named by `issuer`.

## In the synced folder

Under the workspace's `.aleph/identity/`, a folder that syncs with the rest of
the workspace:

```
.aleph/identity/
  requests/<device>.json
  <person>/devices/<device>.json
  <person>/removals/<device>.json
  <person>/holders/<device>.json
```

- `requests/<device>.json` holds a request. Its author deletes it once it is
  approved, cancelled or expired. No other computer deletes it.
- `<person>/devices/<device>.json` holds a record.
- `<person>/removals/<device>.json` holds a removal statement.
- `<person>/holders/<device>.json` holds a holder statement. A computer writes its
  own when the identity is made on it, when it is recovered on it, and when the
  sheet is typed into an approved computer so that it holds the key too.

`<device>` and `<person>` are public keys in hex. The folder holds public material
alone: no seed, no word and no passphrase is ever written there.

A file is written once, and a file that holds a valid document is never
rewritten, so two computers never contend for one and a sync service has nothing
to merge. A file that fails the reader's check holds no document: a writer with a
valid document for that path writes over it, so a file planted at a path cannot
keep a document out. Nothing is written over a file that a sync service keeps
online only. A reader ignores a file whose name disagrees with its content, whose
signature fails, or that is larger than 4,096 bytes (a record is about 600).

### How a file is read and written

Anyone who can write to the folder can put a link, a pipe or a very large file
where a document belongs, so a reader trusts nothing about a file before it has
the file open:

- It takes the stat of the name itself, so a link is seen as a link, and it opens
  nothing but a plain file of at most 4,096 bytes.
- It opens the file without following a link and without waiting (`O_NOFOLLOW`
  and `O_NONBLOCK`, where the system has them), takes the stat again from the open
  file, and reads at most 4,097 bytes.
- A file that a sync service keeps online only is never opened. The reader asks
  the service for it, at most once a minute, and reads the path as holding nothing
  until the file is back.

A writer never leaves the folder:

- It makes each folder of a path one level at a time, and stops when a level is a
  link or a file.
- It checks that the folder it is about to write in is, by its real path, the one
  under the workspace's `.aleph/identity/`.
- It creates a file in the mode that fails when anything stands at the name, a
  link included. To write over a file that holds no document, it creates a staged
  file with a random name in the same mode and renames it into place.

### How a reader keeps a hostile folder cheap

Anyone who can write to the folder can fill it with names, so a reader looks a
document up by its path wherever it knows the path, and lists a folder only for
what it can't name beforehand:

- A computer that waits for its approval looks for
  `<person>/devices/<its own key>.json` under every folder whose name is a key.
- A computer of the person looks up the removal and the holder statement of each
  device it knows of, at `<person>/removals/<device>.json` and
  `<person>/holders/<device>.json`. The devices it knows of are the person's own,
  since only the person key signs a record.
- It lists `requests/` and `<person>/devices/`, because a new request or a new
  computer's record has a name no one knew before. A listing gives at most 200
  documents, and only documents that passed the check count toward them, so names
  that hold nothing never hide a document.

The desktop keeps each file's verdict, the document it held or none, with the
file's stat (its inode, size and time), and reads a file again only once its stat
changes. An unchanged folder then costs one stat per file. One pass over the
folder (a tick makes at most three: the waiting computer's, the exchange and the
page's) examines at most 4,096 names, each name listed and each path looked up,
and reads at most 64 files it holds no verdict for. Past either limit the pass
stops reading and reports that it is incomplete, and the next pass goes on from
the verdicts the last one kept. The lookups by path run before any listing, so a
flood of names cannot use the budget up before them. A folder that holds more
than 4,096 names is read in part, and someone who plants that many can hide what
lies past them, as someone who deletes a file can.

On a computer with no identity, the page says which computer made the
workspace's identity only when one person alone has a record there that stands
and the folder was read whole. A record is signed by its own person, so anyone
can plant one under a key of their own and backdate it: when two compete, the
page says that the workspace has an identity and names no computer.

### The life of a request

A request is alive for 30 minutes after `requested_at`, with 5 minutes of
allowance for clocks that disagree. An approver allows 5 wrong codes for one
request, after which the request is dead and the new computer asks again with new
words. While its request is alive, the new computer writes it again at each tick,
so a write that failed or a file deleted since comes back.

The new computer judges its approval's time by its own clock. A record's
`issued_at` is chosen by whoever signed it, so it bounds nothing on its own. The
new computer takes an approval until 45 minutes after it asked: the request's 30
minutes, the 5 minutes of allowance, and 10 more for a sync service that brings
an approval late. Then it stops, deletes its request and forgets the words and
their code key, and its page says that the request ran out. Someone who works out
the four words from the request's `proof` has those 45 minutes to plant a record,
and no longer.

## On each computer

A computer keeps its own state in its app data, never in the synced folder: the
device key and, on a computer that holds it, the person key, each sealed by the
operating system's key store or by a passphrase the person typed; the public
statement that approves this computer; and the union of the records, removals and
holder statements it has seen. A person key made or typed on one computer stays
there. Another computer gets a statement from an approval and never the key,
unless its person types the recovery sheet into it.

When the recovery sheet brings an identity back to a computer whose keys can't
be read (a reset key store, a damaged sealed file, or another computer's data
copied over), the computer keeps the records, removals and holder statements its
data knew of that identity, and remembers the device key its data held in
`state.json`'s `earlier` list. A state with no `earlier` field has none. Aleph
can't tell this computer's own earlier key from the key of the computer its data
was copied from, which may still be in use, so nothing removes that key by
itself: the Identity page marks its row until it is removed, and its Remove asks
first. The desktop picks the key
store once the app is ready, because the operating system's store reports itself
unavailable before then.

## Not yet

- N2 adds the signature of a published block: the `author_pubkey`, the
  `signature` over the block's canonical JSON and the signer's proof inside the
  block, using the rules above with a purpose of its own.
- N3 adds the instance: it receives the same documents as a further carrier, and
  refuses a signature of a removed device by calling the same check.
- The phone holds no key. It reads and writes the documents above through the
  folder and signs nothing until phase 4.
