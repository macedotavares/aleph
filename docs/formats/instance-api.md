# The instance's API

An instance is a server that keeps signed documents and gives each published
node an address. It stores the blocks a person publishes, the request that
unpublishes one, the record of a node's latest release, the claim of a name, the request to leave, a person's profile
card, the removals of their computers and the invitations left in a person's
inbox, and what the private link of a person's node opens. It serves each block as JSON and as a page, and it resolves a name to a
key. This document describes what it accepts,
what it answers and in what order it judges a request, so that a second
implementation can be built from this text together with
[signed-block.md](signed-block.md), which holds the block, the card, the
statements and the check of a block, and [identity.md](identity.md), which holds
the keys, the device statements and the removals.

The first implementation is `packages/api`. The routes, the schemas and a typed
client are written once in `packages/shared/src/instance-api`, and the checks of
the four documents are in `packages/identity`. The desktop app publishes through
these routes in the builds that have identity (`docs/engine.md`, Publishing).

An instance never signs anything. It has no account, no password, no session and
no cookie, because a signature is the only credential. Anyone may deliver a
signed document, and who carried it makes no difference. The rules under "What a
write goes through" are what make that safe.

Two words have a fixed meaning here. An **author** is the key that blocks are
published under, which is a person's own key or the key of a shared node. A
**person** is a key that vouches for computers. For someone's own blocks the two
are one key.

Every example here is invented and comes from the test vectors, so its keys,
signatures and fingerprints are real. The examples are for an instance whose
domain is `aleph.example`, with its clock at `2026-12-24T12:00:00Z`.

## The routes

There are twenty-seven JSON routes and two that answer a browser. The public
description of the twenty-seven is [instance-api.json](instance-api.json), an OpenAPI
3.1 document that the instance also serves at `/v1/openapi.json`. It is made
from the schemas in the code, and a test fails when the committed copy differs.
Some rules can't be said in JSON Schema (a name's rules, that a number is an
integer, that no id is listed twice), so a document that fits the schema can
still be refused. The check described here is the judge.

The instance holds the path and the query of a request to their shapes, and it
hands a signed body to the check unjudged, so one fault gets one refusal. A
member of a path or a query that has the wrong form answers `malformed`, and a
query member the route doesn't know is ignored. A route that takes a body needs
`content-type: application/json`, and the body has to be valid UTF-8.

| Name               | Method and path                                         | What it does                                                                             |
| ------------------ | ------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `health`           | `GET /health`                                           | Answers that the instance is running.                                                    |
| `instance`         | `GET /v1/instance`                                      | Tells the protocol, the domain, who may take a name, the limits and where the source is. |
| `apiDocument`      | `GET /v1/openapi.json`                                  | Serves the OpenAPI document.                                                             |
| `wellKnown`        | `GET /.well-known/aleph.json?name=`                     | Answers the key of one name.                                                             |
| `resolveHandle`    | `GET /v1/handles/{name}`                                | Resolves a current or former name, with its claim.                                       |
| `claimHandle`      | `PUT /v1/handles/{name}`                                | Claims a name, or renames an author to it.                                               |
| `readAuthor`       | `GET /v1/authors/{author}`                              | Tells what the instance holds about an author.                                           |
| `listBlocks`       | `GET /v1/authors/{author}/blocks?after=&limit=&device=` | Lists an author's published blocks.                                                      |
| `listReleases`     | `GET /v1/authors/{author}/releases?after=&limit=`       | Lists the latest release of each of an author's nodes.                                   |
| `listTakedowns`    | `GET /v1/authors/{author}/takedowns`                    | Lists the nodes of an author's that the operator took down.                              |
| `leave`            | `POST /v1/authors/{author}/release`                     | Removes an author's blocks and releases their names.                                     |
| `writeBlocks`      | `POST /v1/blocks`                                       | Publishes and unpublishes blocks, and stores release records and a card.                 |
| `readBlock`        | `GET /v1/blocks/{author}/{id}`                          | Serves a block as it was signed.                                                         |
| `readTree`         | `GET /v1/blocks/{author}/{id}/tree?limit=`              | Serves a block and the published blocks under it.                                        |
| `readRelease`      | `GET /v1/blocks/{author}/{id}/release`                  | Serves the record of a node's latest release as it was signed.                           |
| `readDevices`      | `GET /v1/people/{person}/devices`                       | Lists a person's device statements and removals.                                         |
| `readRemoval`      | `GET /v1/people/{person}/removals/{device}`             | Serves the removal of one computer.                                                      |
| `removeDevice`     | `PUT /v1/people/{person}/removals/{device}`             | Stores a removal.                                                                        |
| `leaveInvitation`  | `PUT /v1/people/{person}/inbox/{from}/{room}`           | Leaves an invitation to a shared node in a person's inbox.                               |
| `readInbox`        | `POST /v1/people/{person}/inbox/read`                   | Serves a person's inbox to that person.                                                  |
| `waitInbox`        | `POST /v1/people/{person}/inbox/wait?after=`            | Answers that person the moment their inbox changes, or after a while.                    |
| `deleteInvitation` | `POST /v1/people/{person}/inbox/{from}/{room}/delete`   | Deletes one invitation from an inbox.                                                    |
| `readLink`         | `GET /v1/people/{person}/links/{node}`                  | Serves what the private link of a person's node opens.                                   |
| `readLinkRelease`  | `GET /v1/people/{person}/links/{node}/release`          | Serves the sealed release that link opens.                                               |
| `keepLink`         | `PUT /v1/people/{person}/links/{node}`                  | Keeps what the link opens, or closes it.                                                 |
| `claimInstance`    | `POST /v1/operator/claim`                               | Makes the person who signed it the operator, with the code the instance printed.         |
| `orderInstance`    | `POST /v1/operator/orders`                              | Does one order of the operator, and answers the rules and lists.                         |

In the examples below, `<row>` stands for the id of Ana's row "Book the ferry",
`019b4f2a-7c00-7000-8000-000000000001`, and `<ana>` stands for her own
`author`, which is
`0ae8ccf2384f5b3192c27f0cb4a6e8119aee0fd2ceb8557d6b5240c0f8ac9013`. A document that is shown elsewhere in
this file or in [signed-block.md](signed-block.md) is written as `{ … }`. The
requests run in the order shown, apart from the reads of an unpublished block,
which follow the unpublishing.

### `health`

```
GET /health
200 {"ok":true}
```

### `instance`

```
GET /v1/instance
200 {"protocol":1,"domain":"aleph.example","registration":"listed",
     "limits":{"block_bytes":1048576,"request_bytes":8388608,
               "blocks_per_author":100000,"bytes_per_author":536870912,
               "names_per_author":5,"items_per_write":1000,
               "removals_per_person":100,"invitation_bytes":12288,
               "invitations_per_inbox":200,"invitations_per_sender":100},
     "source":"https://example.org/source"}
```

### `apiDocument`

```
GET /v1/openapi.json
200 {"openapi":"3.1.0","info":{"title":"Aleph instance API","version":"1"}, … }
```

### `claimHandle`

The body is a signed claim. The answer's `result` is `claimed` for an author's
first name, `renamed` for a change of name and `unchanged` for the name they
already go by.

```
PUT /v1/handles/ana
{"claim":{ … },"sig":"0fde70db4858a51325ea67c3d6d57c6c9eef4036188cd669d99a596a0a7af3caec30569264eb7ac79774a99a98f3698093183cba4d967375098ce1e5f8b5350d","signer":{ … }}
200 {"result":"claimed","name":"ana","author":"<ana>"}
```

### `writeBlocks`

The body is `{ publish, unpublish, releases, profile }`, each optional. `publish`
is a list of signed blocks, `unpublish` a list of signed requests to unpublish,
`releases` a list of signed release records, and `profile` one card. The answer
has one result for each item, in the request's order. The results of the release
records are in `released`, which is there only when the request carried some.

A client sends a node's release record in the write that holds the node's last
documents, so the two are stored together or not at all.

```
POST /v1/blocks
{"publish":[{ … },{ … }],"profile":{ … }}
200 {"published":["stored","stored"],"unpublished":[],"profile":"stored"}
```

### `wellKnown`

The route answers 200 for every request. It holds no name in `names` when none
is asked, or when the name is unknown or released, and it never lists every name.
A former name resolves to its author's key.

```
GET /.well-known/aleph.json?name=ana
200 {"names":{"ana":"<ana>"}}
```

### `resolveHandle`

`current` is the author's name today, which differs from `name` when `name` is a
former one. `claim` is the claim of the name asked for. `profile` is the signed
card when the instance holds one that it can serve. A released name answers
`released`, with the release.

```
GET /v1/handles/ana
200 {"name":"ana","domain":"aleph.example","author":"<ana>","current":"ana",
     "claim":{ … },"profile":{ … }}
```

### `readAuthor`

`blocks` counts the addresses the author uses, unpublished ones included. `name`
and `claim` are present while the author goes by a name, `former_names` when
they have had others, and `release` only while they have no current name. An
author the instance never registered answers `not-found`.

```
GET /v1/authors/<ana>
200 {"author":"<ana>","blocks":2,"name":"ana","claim":{ … },"profile":{ … }}
```

### `listBlocks`

The list is in the order of the ids, 100 entries at a time unless `limit` asks
for another number. `limit` is a number from 1 to 9999, and the instance answers
at most 1,000 entries. `more` holds the last id when there are more, and the
next request passes it as `after`. `device` keeps only what that computer
signed. Each entry gives the held body's own `published_at` and `updated_at`, so
a client can rebuild that body and compare fingerprints without fetching it.
Unpublished addresses are left out. A withheld block is listed with
`withheld: true`, and one the operator took down with `taken_down`, the id of the
node it went with, so that its author can still unpublish it.

```
GET /v1/authors/<ana>/blocks?limit=1
200 {"blocks":[{"id":"<row>",
       "fingerprint":"e6113370c3a6fda6b7cbfb1da1b4afc4e889fc7a68918f91261d615a0d2b9dff",
       "published_at":"2026-12-23T10:15:00Z","updated_at":"2026-12-10T09:30:00Z",
       "signer":"<ana>",
       "device":"a19e243b68c894969618de08a73f0b0eb26cab4b5e8d6de3f3fde13fd2638051"}],
     "more":"<row>"}
```

### `listReleases`

The latest release of each of the author's nodes, in the order of the ids, paged
by `after`, `limit` and `more` as `listBlocks` is. Each entry says what its record
says, who signed it, and `withheld: true` when the computer that signed it was
removed. A block that went public under a released node has no record of its own.
A node the operator took down is left out.
An instance from before the records answers `not-found`, and it ignores `releases`
in a write.

### `listTakedowns`

The nodes of an author's that the instance's operator took down, in the order of
their ids, each with the time and the reason the operator wrote to the author. A
node that went down with the one above it isn't listed by itself. Anyone can ask,
because a read carries no signature, so a reason says nothing that is for the
author alone. An instance from before the takedowns answers `not-found`.

```
GET /v1/authors/<ana>/takedowns
200 {"takedowns":[{"node":"<row>","taken_down_at":"2027-01-01T10:00:00Z",
       "reason":"It lists where people live."}]}
```

### `readRelease`

The answer is the stored record, byte for byte. A node that isn't published
answers as `readBlock` does, a published one with no record answers `not-found`,
and a record whose computer was removed answers `withheld` with the removal.

### `readBlock`

The answer is the stored document, byte for byte, which is the canonical JSON of
the whole signed value as the instance verified it.

```
GET /v1/blocks/<ana>/<row>
200 {"block":{ … },"sig":"c12b9d1f5fbe60629b599725837bbae6a7a934057d8386b14214b435cc4bc5b2fa911fedbd740e53bcf19a9b3b15d23464b2d89ddbcb88e9be73de2d1a18f101","signer":{ … }}
```

### `readTree`

The answer holds the block and the published blocks under it, level by level,
following each block's `children` within the same author. Each block appears
once, so a block that lists itself, or two that list each other, end. A row that
isn't held, is unpublished, is withheld or was taken down is left out with
everything under it.
`limit` is a number from 1 to 9999, 200 when it is absent and at most 1,000.
`truncated` is true when the limit left out a row that would have been served.

```
GET /v1/blocks/<ana>/<row>/tree
200 {"blocks":[{ … }],"truncated":false}
```

### `readDevices`

The answer lists the statements of the computers that have signed something the
instance accepted for the person, and the removals it holds. Both lists are
empty for someone it never saw. A computer that has read its person's inbox is
listed too, though the instance keeps nothing of a request to read (The inbox,
The two requests).

Someone who shares a node with the person reads this list to learn which
computers an invitation is wrapped for ([shared-node.md](shared-node.md), The
wraps). The sender's Aleph checks each statement and each removal itself, so a
key that an instance added to the list gets no wrap.

```
GET /v1/people/<ana>/devices
200 {"person":"<ana>","statements":[{ … }],"removals":[{ … }]}
```

### `removeDevice`

The body is a removal, as [identity.md](identity.md) describes it, and the path
names its person and the computer it removes. This removes Ana's laptop.

```
PUT /v1/people/<ana>/removals/25f3a216640686fdbe15fcf28e363bc9289f4689c346b586ac85c2b3504841eb
{"v":1,"purpose":"device-removal","issuer":"<ana>","subject":"25f3a216640686fdbe15fcf28e363bc9289f4689c346b586ac85c2b3504841eb","issued_at":"2026-12-20T09:00:00Z","sig":"e5fd6e83c9bf000ae02127167344fe62e0856f70717cdfd6be327b6715e9d5e420d3e89dda625e0f419bbe4f93a6be3b480c4a6f86cdae0b1cf724083c4c790c"}
200 {"result":"stored"}
```

A removal of a computer that already has one answers `unchanged`, and the first
removal stays.

### `readRemoval`

The answer is the stored removal's bytes, or `not-found`. A reader that checks a
document asks this for the signer named by the statement's `issuer` and the
proof's `device`, as [signed-block.md](signed-block.md) asks of every carrier. A
listing can be held back, and a lookup by key can't.

```
GET /v1/people/<ana>/removals/25f3a216640686fdbe15fcf28e363bc9289f4689c346b586ac85c2b3504841eb
200 {"issued_at":"2026-12-20T09:00:00Z","issuer":"<ana>","purpose":"device-removal",
     "sig":"e5fd6e83c9bf000ae02127167344fe62e0856f70717cdfd6be327b6715e9d5e420d3e89dda625e0f419bbe4f93a6be3b480c4a6f86cdae0b1cf724083c4c790c",
     "subject":"25f3a216640686fdbe15fcf28e363bc9289f4689c346b586ac85c2b3504841eb","v":1}
```

### `leaveInvitation`

The body is an invitation, as [shared-node.md](shared-node.md) describes it, and
the path names the person it is for, the person who sends it and the room of the
node. In these three examples `<bea>` stands for Bea as a person, who is
`1afea65b22d7384e860438900729145b3512413ea610f9b3ad213997962bcbf4`, and `<shop>`
for the room of the node she shares with Ana, which is
`47f19c6a447db2b21f216b5a04e6e9c792f23d80757eb5b2d17f6d7b0122c081`. Bea has no
name on `aleph.example`, and she needs none to leave an invitation there. The
invitation's key is wrapped for Ana's own key and for her desktop, which
`<desktop>` stands for.

```
PUT /v1/people/<ana>/inbox/<bea>/<shop>
{"invitation":{"v":1,"to":"<ana>","from":"<bea>","handle":"bea","domain":"other.example","room":"<shop>","wraps":[{"to":"<ana>","box":"…"},{"to":"<desktop>","box":"…"}],"sealed":"…","sent_at":"2026-12-23T10:15:00Z"},"sig":"…","signer":{ … }}
200 {"result":"stored"}
```

The same invitation sent again answers `unchanged`.

### `readInbox`

The body is a signed request to read (The inbox, below), which only a computer
of the inbox's own person may sign. The answer holds every invitation in the
inbox as it was stored, the one that arrived first at the top.

```
POST /v1/people/<ana>/inbox/read
{"read":{ … },"sig":"…","signer":{ … }}
200 {"invitations":[{"invitation":{ … },"sig":"…","signer":{ … }}]}
```

### `waitInbox`

The body is a signed request to read, the same document `readInbox` takes. The
instance holds the request open until the inbox's mark differs from `after`, and
answers `changed`, or answers `quiet` once its time is up (Waiting for a change,
below). Bea's invitation arrives while Ana's computer waits:

```
POST /v1/people/<ana>/inbox/wait?after=6
{"read":{ … },"sig":"…","signer":{ … }}
200 {"result":"changed","mark":7}
```

### `deleteInvitation`

The body is a signed request to delete, from the inbox's person or from the
sender of the invitation it names. `unchanged` answers a request for an
invitation the inbox doesn't hold.

```
POST /v1/people/<ana>/inbox/<bea>/<shop>/delete
{"delete":{ … },"sig":"…","signer":{ … }}
200 {"result":"deleted"}
```

### `readLink`

The path names the node's owner and the node's id. The answer holds the open of the
node's room and the link's answer, each as it was signed
([shared-node.md](shared-node.md), The link). Anyone may ask, because everything in it
that opens the node is sealed for the link.

```
GET /v1/people/<ana>/links/<row>
200 {"open":{ … },"answer":{ … }}
```

### `readLinkRelease`

The sealed bytes of the release the link opens, as base64. Their SHA-256 is the
answer's `digest`. A link that opens the live node has no release, and answers
`not-found` here.

```
GET /v1/people/<ana>/links/<row>/release
200 {"sealed":"…"}
```

### `keepLink`

The body is a write signed by one of the owner's computers (The links, below). The
same write sent again answers `unchanged`.

```
PUT /v1/people/<ana>/links/<row>
{"keep":{"v":1,"domain":"aleph.example","person":"<ana>","node":"<row>","room":"<shop>","answer":"…"},
 "sig":"…","signer":{ … },"open":{ … },"answer":{ … }}
200 {"result":"stored"}
```

### `claimInstance`

The body is a signed claim (The operator, below). The answer is the same as an
order's.

```
POST /v1/operator/claim
{"operator_claim":{ … },"sig":"…","signer":{ … }}
200 {"rules":{"handles":"listed","rooms":"listed","blocks_per_author":100000,
     "bytes_per_author":536870912,"rooms_per_person":100},
     "lists":{"handles":[{"subject":"<ana>","added_at":"2026-12-24T12:00:00Z","name":"ana"}],
     "rooms":[],"barred":[]}}
```

### `orderInstance`

The body is a signed order (The operator, below). `name` is there in the answer
when the key holds a handle here.

```
POST /v1/operator/orders
{"operator_order":{ … "order":{"do":"set","rule":"handles","value":"open"} … },"sig":"…","signer":{ … }}
200 {"rules":{"handles":"open", … },"lists":{ … }}
```

### `leave`

The body is a signed request to leave. `blocks_removed` counts the addresses
that were deleted, unpublished ones included.

```
POST /v1/authors/<ana>/release
{"release":{ … },"sig":"88f9932e6300ca533df46d057752ffb28edaab5e66d04c1dbfe49854357902c8a1190372692e57430c76197e3d94f688ba5599a428f3ae3ed05e55e2906f630f","signer":{ … }}
200 {"result":"released","blocks_removed":2}
```

After it, the author's name answers `released`.

```
GET /v1/handles/ana
410 {"error":{"code":"released","release":{ … },
     "message":"The author has left this instance."}}
```

## The four documents

The instance keeps four documents that no other part of the format has. Each is
a body, a signature over the bytes of the signing rule, and a `signer`, which is
the same proof a block carries. It also reads two requests about an inbox, which
have the same three parts and are never kept (The inbox, below). The fingerprint of each is the SHA-256 of the
canonical JSON of its body. The encodings are the block's: `v` is the integer
`1`, a key is 64 lowercase hex characters and a time is such as
`2026-12-23T10:15:00Z`. The rules of [signed-block.md](signed-block.md) about
numbers, text and `__proto__` apply to the whole value. A member of the body
that a reader doesn't know is kept, and the signature covers it.

| Document             | Purpose          | Body                                                             | Who may sign                          |
| -------------------- | ---------------- | ---------------------------------------------------------------- | ------------------------------------- |
| Request to unpublish | `unpublish`      | `tombstone`: `{ v, id, author, unpublished_at }`                 | Whoever may sign the author's blocks. |
| Release record       | `node-release`   | `record`: `{ v, id, author, number, announced_at, released_at }` | Whoever may sign the author's blocks. |
| Claim of a name      | `handle`         | `claim`: `{ v, name, domain, author, claimed_at }`               | Whoever may sign the author's blocks. |
| Request to leave     | `handle-release` | `release`: `{ v, domain, author, released_at, moved_to }`        | A computer of the author's own key.   |

`id` follows the rule of a block's `id`. A `name` is 3 to 32 characters from
`a-z`, `0-9` and `-`, with a letter or digit first and last and no two hyphens in
a row. A `domain` is a host as a URL holds it, in lower case, with its port when
the port isn't the scheme's own, such as `aleph.example` or `localhost:3001`.
`moved_to` is optional and is a domain. A tombstone, a release record and a claim
may carry a `grant` beside them, as a block does. A request to leave carries none
that anybody reads. Its body and its purpose are named `release` and
`handle-release`, and neither has to do with a release record.

The check of each is the check of a block with its own body and purpose. It
answers `malformed` when the value isn't an object whose body is an object with
an integer `v`, then `unknown-version` when `v` isn't 1, then `malformed` when
the shape is wrong or the body has no canonical form. Then, for a tombstone,
a release record and a claim, it applies `checkActsFor` of a block's check, which answers
`bad-statement`, `wrong-device`, `bad-signature`, `removed`, `no-grant` or
`bad-grant`. A request to leave takes a narrower rule. It answers the first four
of those for the same reasons, and `wrong-author` when the signer's person isn't
`release.author`, so a member who holds a grant can't take a shared node off the
instance.

### Request to unpublish

Ana's desktop unpublishes her row. The request says that from
`unpublished_at` on, the address holds nothing.

```json
{
  "tombstone": {
    "v": 1,
    "id": "019b4f2a-7c00-7000-8000-000000000001",
    "author": "0ae8ccf2384f5b3192c27f0cb4a6e8119aee0fd2ceb8557d6b5240c0f8ac9013",
    "unpublished_at": "2026-12-23T11:00:00Z"
  },
  "sig": "9fdd6b4aa0cd0c56e41f4a4e9cabd244e2f88cd17e31a65169521a83b9db37f9763014e2f8f43569e8a88f566248e9c1a8490ba2b8aa5506c684ffeb10f5550b",
  "signer": {
    "device": "a19e243b68c894969618de08a73f0b0eb26cab4b5e8d6de3f3fde13fd2638051",
    "statement": {
      "v": 1,
      "purpose": "device",
      "issuer": "0ae8ccf2384f5b3192c27f0cb4a6e8119aee0fd2ceb8557d6b5240c0f8ac9013",
      "subject": "a19e243b68c894969618de08a73f0b0eb26cab4b5e8d6de3f3fde13fd2638051",
      "issued_at": "2026-12-01T09:00:00Z",
      "sig": "8ee7a885388b565c88bb4fccf77f5af0a208fd73cfdc209032bd7aea2d9a3077acfada444d1652271e5f84f0e2c792043e10929382ae3fe0ee381ca67ee8c700"
    }
  }
}
```

The signature covers these bytes, in UTF-8, with no newline after the last:

```
aleph-sig-v1
unpublish
{"author":"0ae8ccf2384f5b3192c27f0cb4a6e8119aee0fd2ceb8557d6b5240c0f8ac9013","id":"019b4f2a-7c00-7000-8000-000000000001","unpublished_at":"2026-12-23T11:00:00Z","v":1}
```

The fingerprint is `723e53c0638b4e8763d3f62efdc8421fb9e881c107cbad202bbe7ac4429eedeb`.

### Release record

Each time an author releases a node, which publishes it or publishes what changed
in it, a release record says so. Ana's desktop releases her row for the first
time. `number` is a whole number from 1, one more than the node's last release.
`announced_at` is the time of the node's latest release that was announced to the
people who follow the author, and it is never later than `released_at`. An
announced release has the two times equal. A release made quietly keeps the
`announced_at` of the record before it, and leaves the member out when no release
of the node was announced. So the one record an instance keeps tells both when
readers last got something and when that was last announced.

```json
{
  "record": {
    "v": 1,
    "id": "019b4f2a-7c00-7000-8000-000000000001",
    "author": "0ae8ccf2384f5b3192c27f0cb4a6e8119aee0fd2ceb8557d6b5240c0f8ac9013",
    "number": 1,
    "announced_at": "2026-12-23T10:30:00Z",
    "released_at": "2026-12-23T10:30:00Z"
  },
  "sig": "7df569d560ee907778e6c14ed268532987c1728607213ecb01d0a47626da7fc8686d2150a1a2c56c47122cf40ddda94d05f0b5fe7f02d7ae990ae89acd32d00d",
  "signer": {
    "device": "a19e243b68c894969618de08a73f0b0eb26cab4b5e8d6de3f3fde13fd2638051",
    "statement": {
      "v": 1,
      "purpose": "device",
      "issuer": "0ae8ccf2384f5b3192c27f0cb4a6e8119aee0fd2ceb8557d6b5240c0f8ac9013",
      "subject": "a19e243b68c894969618de08a73f0b0eb26cab4b5e8d6de3f3fde13fd2638051",
      "issued_at": "2026-12-01T09:00:00Z",
      "sig": "8ee7a885388b565c88bb4fccf77f5af0a208fd73cfdc209032bd7aea2d9a3077acfada444d1652271e5f84f0e2c792043e10929382ae3fe0ee381ca67ee8c700"
    }
  }
}
```

The signature covers these bytes, in UTF-8, with no newline after the last:

```
aleph-sig-v1
node-release
{"announced_at":"2026-12-23T10:30:00Z","author":"0ae8ccf2384f5b3192c27f0cb4a6e8119aee0fd2ceb8557d6b5240c0f8ac9013","id":"019b4f2a-7c00-7000-8000-000000000001","number":1,"released_at":"2026-12-23T10:30:00Z","v":1}
```

The fingerprint is `5ff91735b3897147a2d0717b874e9b28173789825cf1297d69be37ac74eaa6ba`.

### Claim of a name

Ana's desktop claims `ana` on `aleph.example`. The domain is inside the signed
body, which stops a claim made for one instance from being used on another.

```json
{
  "claim": {
    "v": 1,
    "name": "ana",
    "domain": "aleph.example",
    "author": "0ae8ccf2384f5b3192c27f0cb4a6e8119aee0fd2ceb8557d6b5240c0f8ac9013",
    "claimed_at": "2026-12-23T10:00:00Z"
  },
  "sig": "0fde70db4858a51325ea67c3d6d57c6c9eef4036188cd669d99a596a0a7af3caec30569264eb7ac79774a99a98f3698093183cba4d967375098ce1e5f8b5350d",
  "signer": {
    "device": "a19e243b68c894969618de08a73f0b0eb26cab4b5e8d6de3f3fde13fd2638051",
    "statement": {
      "v": 1,
      "purpose": "device",
      "issuer": "0ae8ccf2384f5b3192c27f0cb4a6e8119aee0fd2ceb8557d6b5240c0f8ac9013",
      "subject": "a19e243b68c894969618de08a73f0b0eb26cab4b5e8d6de3f3fde13fd2638051",
      "issued_at": "2026-12-01T09:00:00Z",
      "sig": "8ee7a885388b565c88bb4fccf77f5af0a208fd73cfdc209032bd7aea2d9a3077acfada444d1652271e5f84f0e2c792043e10929382ae3fe0ee381ca67ee8c700"
    }
  }
}
```

The signature covers these bytes, in UTF-8, with no newline after the last:

```
aleph-sig-v1
handle
{"author":"0ae8ccf2384f5b3192c27f0cb4a6e8119aee0fd2ceb8557d6b5240c0f8ac9013","claimed_at":"2026-12-23T10:00:00Z","domain":"aleph.example","name":"ana","v":1}
```

The fingerprint is `56e0cd4b633bca05cbe24d36fdad681283e501e51adea8d8a8f1bd85bf184cb3`.

### Request to leave

Ana leaves `aleph.example` and says she went to `other.example`.

```json
{
  "release": {
    "v": 1,
    "domain": "aleph.example",
    "author": "0ae8ccf2384f5b3192c27f0cb4a6e8119aee0fd2ceb8557d6b5240c0f8ac9013",
    "released_at": "2026-12-24T09:00:00Z",
    "moved_to": "other.example"
  },
  "sig": "88f9932e6300ca533df46d057752ffb28edaab5e66d04c1dbfe49854357902c8a1190372692e57430c76197e3d94f688ba5599a428f3ae3ed05e55e2906f630f",
  "signer": {
    "device": "a19e243b68c894969618de08a73f0b0eb26cab4b5e8d6de3f3fde13fd2638051",
    "statement": {
      "v": 1,
      "purpose": "device",
      "issuer": "0ae8ccf2384f5b3192c27f0cb4a6e8119aee0fd2ceb8557d6b5240c0f8ac9013",
      "subject": "a19e243b68c894969618de08a73f0b0eb26cab4b5e8d6de3f3fde13fd2638051",
      "issued_at": "2026-12-01T09:00:00Z",
      "sig": "8ee7a885388b565c88bb4fccf77f5af0a208fd73cfdc209032bd7aea2d9a3077acfada444d1652271e5f84f0e2c792043e10929382ae3fe0ee381ca67ee8c700"
    }
  }
}
```

The signature covers these bytes, in UTF-8, with no newline after the last:

```
aleph-sig-v1
handle-release
{"author":"0ae8ccf2384f5b3192c27f0cb4a6e8119aee0fd2ceb8557d6b5240c0f8ac9013","domain":"aleph.example","moved_to":"other.example","released_at":"2026-12-24T09:00:00Z","v":1}
```

The fingerprint is `d82d39ed451810a9e98e55bcde404e9dce45de9661eeda90fff8c95bc8e3e05e`.

## What a write goes through

`POST /v1/blocks` works in two phases. The first judges every item and touches no
row. The second is one transaction, so a request is stored whole or not at all.

The request is `malformed` unless its body is an object, `publish`, `unpublish`
and `releases` are lists where they are given, it holds 1 to 1,000 items in all
(the card counts as one), no address (`author` with `id`) appears twice among the
blocks and the requests to unpublish, and none twice among the release records.

The items are then judged in order: the blocks, the requests to unpublish, the
release records and the card. The first failure ends the request, and the error names the item.

1. The document's check, with the removals the instance holds for the person its
   statement names. A refusal keeps its own name.
2. The whole signed value has a canonical form (`malformed`), and its bytes are
   at most `block_bytes` long (`too-large`).
3. Its time (`published_at`, `unpublished_at`, `released_at` or `issued_at`) is at most five
   minutes ahead of the instance's clock (`ahead-of-clock`).
4. Its author goes by a name on this instance (`not-registered`).

The instance then applies the items inside one transaction. A removal or a
release can arrive while the first phase runs, so the transaction first asks
again whether each signer's computer is removed (`removed`) and whether each
author still has a name (`not-registered`). Each item then meets what is held.
An author who left has a **floor**, the `released_at` of their release, and
anything signed at or before it is `stale`, the card included. A block or a release
record at an address that a takedown covers is `taken-down`, whatever is held
there. A request to unpublish one is applied as any other is.

| What arrives              | What is held at the address                                                | Result                                          |
| ------------------------- | -------------------------------------------------------------------------- | ----------------------------------------------- |
| A block signed at `t`     | nothing                                                                    | `stored`                                        |
|                           | a block signed earlier                                                     | `stored`, in its place                          |
|                           | a block of time `t` with the same fingerprint, signed by the same computer | `unchanged`                                     |
|                           | a block of time `t` with the same fingerprint, signed by another computer  | `resigned`, and the stored document is replaced |
|                           | a block of time `t` with another fingerprint                               | `conflict`                                      |
|                           | a block signed later                                                       | `stale`                                         |
|                           | a tombstone signed before `t`                                              | `stored`, in its place                          |
|                           | a tombstone signed at `t` or later                                         | `stale`                                         |
| A tombstone signed at `u` | nothing                                                                    | `unpublished`                                   |
|                           | a block signed at `u` or earlier                                           | `unpublished`, in its place                     |
|                           | a block signed later                                                       | `stale`                                         |
|                           | a tombstone signed earlier                                                 | `unpublished`, in its place                     |
|                           | a tombstone signed at `u`                                                  | `unchanged`                                     |
|                           | a tombstone signed later                                                   | `stale`                                         |

A tie between a block and a tombstone goes to the tombstone, because
unpublishing is the safer reading of two documents signed in the same second.
"The same computer" means the same person and the same device. The same computer
makes the same signature, so whatever else differs from the stored copy is
unsigned, and the stored copy stays.

A release record meets the node it names, as the blocks and requests of the same
write left it, and the record held for that node.

| The node                                     | The record held                                                          | Result                                          |
| -------------------------------------------- | ------------------------------------------------------------------------ | ----------------------------------------------- |
| never held                                   | none                                                                     | `not-found`                                     |
| unpublished at `released_at` or later        | none                                                                     | `stale`                                         |
| unpublished before `released_at`             | none                                                                     | `not-found`                                     |
| published, its block signed after the record | none                                                                     | `stale`                                         |
| published, its block signed no later         | none                                                                     | `stored`                                        |
| published                                    | signed earlier, with a lower number                                      | `stored`, in its place                          |
|                                              | signed earlier, with the same number or a higher one, or announced later | `conflict`                                      |
|                                              | signed in the same second, the same fingerprint and computer             | `unchanged`                                     |
|                                              | signed in the same second, the same fingerprint, by another computer     | `resigned`, and the stored document is replaced |
|                                              | signed in the same second, another fingerprint                           | `conflict`                                      |
|                                              | signed later                                                             | `stale`                                         |

A request to unpublish a node deletes its record, and the numbers start again at 1
when the node is published again. A `conflict` says that another of the author's
computers released the node first, so a client reads the list and numbers again.

A card meets the stored card. With none stored it is `stored`. A card with the
same fingerprint is `unchanged` or, when another computer signed it, `resigned`.
Otherwise the card with the later `issued_at` wins, and between two of the same
second the one with the higher fingerprint, so the arriving card is `stored` or
`stale`.

Each accepted document's device statement is kept when it is the first the
instance sees of that computer. After the items the instance counts what each
author and each signer now holds, and a count over its limit answers
`over-quota`, which undoes the whole request.

These rules make delivery by anyone safe. An old copy of a block is `stale`
against the newer version, against the tombstone or against the floor that a
leaving author left behind.

## Names

`PUT /v1/handles/{name}` takes a claim. It is judged in this order: the check of
the claim; the document's size (`malformed`, `too-large`); `claim.name` equals
the path's name (`address-mismatch`); `claim.domain` equals the instance's domain
(`wrong-domain`); `claimed_at` is at most five minutes ahead of the clock
(`ahead-of-clock`). Then, in one transaction:

1. The name is on the instance's reserved list: `name-reserved`.
2. Another key holds or held the name: `name-taken`.
3. The author has no name here now: they never had one, they left, or the operator
   let go of it. Under `listed` registration their key must be one the operator
   listed, or the answer is `registration-closed`. Under `open`, any key may claim.
   Someone who has a name may rename it whatever the list says.
4. The author has left before, or the operator let go of their name: `claimed_at`
   must be later than their release's `released_at`, or than the moment the
   operator's order noted (`stale`).
5. The name is the one the author goes by: the answer is `unchanged`, and a claim
   with a later `claimed_at` replaces the stored one.
6. Otherwise, when the author has a current name, `claimed_at` must be later than
   that claim's (`stale`). A new name when the author already holds
   `names_per_author` names, former and released ones counted, answers
   `too-many-names`. The current name becomes former and this one current. The
   result is `renamed`, or `claimed` when the author had no current name.

A claim that takes its author over the byte limit answers `over-quota` and
stores nothing. An accepted claim's device statement is kept, as for any accepted
document, so a member who claimed a shared node's name is then a person whose
removals the instance accepts.

A name that a key once held on an instance never passes to another key, so an
old mention of `@ana@aleph.example` can't come to point at a stranger. A former
name keeps resolving to its key, and its pages redirect to the current one. A
name gives the display address `@ana@aleph.example/<id>`, the page
`https://aleph.example/@ana/<id>`, and the right to publish under that key on
this instance.

### Leaving

`POST /v1/authors/{author}/release` takes a request to leave. It is judged in
this order: the check of the release; the document's size; `release.author`
equals the path's (`address-mismatch`); the domain (`wrong-domain`); the clock
(`ahead-of-clock`). Then, in one transaction:

- An author with no current name answers `unchanged` when the stored release has
  the same `release` member as this one, whichever of their computers signed it,
  and the stored copy stays. Otherwise the answer is `not-found`.
- `released_at` must be later than the current claim's `claimed_at` (`stale`).
- Every block, tombstone and release record of the author is deleted, and so are their card and
  the invitations in their inbox. What the links of their nodes open is deleted too (The
  links, below). Their names become released, the release is
  stored, and its `released_at` becomes the floor. Removals are kept.

The author's addresses then answer `released` with the release, and nothing
signed at or before that time is accepted again. Leaving is never refused for
quota.

A name can move in two ways here. A new claim moves it to another name on the
same instance, and the old name stays the author's. To move to another instance,
the author claims a name there, publishes their blocks there and sends this
instance a release with `moved_to`. A reader who follows an old address then gets
`released` with the new domain. Moving a name to another key isn't built.

## Removals and withheld blocks

A removal is accepted when it has a statement's shape (`malformed`), its
signature verifies and its purpose is `device-removal` (`bad-statement`), it is
no larger than `block_bytes` (`too-large`), its `issuer` and `subject` equal the
path's person and device (`address-mismatch`), its `issued_at` is at most five
minutes ahead of the clock (`ahead-of-clock`), and the instance knows the person,
as an author or through a device statement (`not-registered`). The last rule
stops a stranger from filling the table. A removal is permanent, so no route
takes one back.

From then on the instance refuses anything new that computer signs. A block it
already holds under that computer's signature is **withheld**: `readBlock`
answers `withheld` with the removal, the tree leaves it out, the list marks it,
and its page says it can't be shown at the moment. The same body signed again by another of the person's
computers arrives as `resigned` and is served again. Whether a block is withheld
is worked out at each read, so a removal rewrites no block. A release record is withheld by the
same rule and signed again the same way. So is a card, and an answer that would hold it leaves it out until a later card,
or the same card signed again, arrives.

A claim of a name and a request to unpublish stay in force when their computer
is removed later, because undoing either by itself would surprise the author. The
author renames with a later claim, or publishes the block again with a later
time.

## Takedowns

The instance's operator can take a node down, with a command on the server
([SELF-HOSTING.md](../../packages/api/SELF-HOSTING.md), Taking a node down). The
takedown covers the node and every node its published blocks list under it at that
moment, level by level. Each of those addresses answers `taken-down` with the
takedown, on every read of a block, a tree or a release record and on the page. A
covered node that another published node holds too is left out of that node's tree.

A node that has a private link and no published block can be taken down too. Its link
answers `taken-down`, and its owner can still close it.

The instance keeps the documents, and refuses a later version of any of them until
the operator lets the node back. It then serves each again as it was signed, less
what the author unpublished meanwhile. A node that two takedowns cover waits for
both, and is refused with the earlier one. A takedown outlives its author's leaving.

## The inbox

Everyone who goes by a name on the instance has an inbox there. Someone who
shares a node with them leaves an invitation in it
([shared-node.md](shared-node.md), An invitation in an inbox), and the person's
Aleph reads the inbox to learn of the node. This is how a share reaches a person
on another instance than the sender's, and a person whose Aleph was closed when
the node was shared. A key with no current name here has no inbox, and the four
routes that take a document answer `not-registered` for it.

An inbox keeps one invitation for each sender and room. The instance can't read
the node's title or the sender's name, because both travel in a sealed box that
only the person's computers open: the box's key is wrapped for the person's key
and for each of their computers, and the instance holds none of those seeds. It
reads the sender's key, the keys the wraps are for, and the handle and the
domain the sender states, which it keeps beside the invitation for its operator
and never checks. An invitation carries no key of the node, so an instance that
loses or leaks an inbox gives nobody the node.

### Leaving an invitation

`PUT /v1/people/{person}/inbox/{from}/{room}` takes an invitation from anyone,
with a name on this instance or without. It is judged in this order, and the
first step that fails gives the answer:

1. Its shape is an invitation's (`malformed`).
2. Its size: the sealed box is at most 4,096 bytes once decoded, there are at
   most 17 wraps, and the canonical bytes of the whole document are at most
   `invitation_bytes` (`too-large`). No signature has been read yet.
3. `to`, `from` and `room` are the path's person, sender and room
   (`address-mismatch`).
4. The invitation's check, with the removals the instance holds for the sender:
   the signature and its proof (`bad-statement`, `wrong-device`,
   `bad-signature`, `removed`), and `from` is the person who vouches for the
   device (`wrong-person`). The instance holds no removals for a sender it never
   saw, so the person's Aleph runs the check again with the removals it knows.
5. `sent_at` is at most five minutes ahead of the clock (`ahead-of-clock`).
6. `from` isn't a key the operator barred (`barred`).

Then, in one transaction, the person must go by a name here (`not-registered`),
and the invitation meets what the inbox holds from that sender for that room:

| What is held                                        | Result                 |
| --------------------------------------------------- | ---------------------- |
| nothing                                             | `stored`               |
| an invitation signed earlier                        | `stored`, in its place |
| one of the same `sent_at` with the same fingerprint | `unchanged`            |
| one of the same `sent_at` with another fingerprint  | `conflict`             |
| one signed later                                    | `stale`                |

The fingerprint is the SHA-256 of the canonical JSON of the `invitation` member.
A new invitation that leaves the inbox with more than `invitations_per_inbox`
answers `inbox-full`, and one that leaves its sender with more than
`invitations_per_sender` on the instance, counted across every inbox, answers
`over-quota`. An invitation that takes the place of another raises neither
count, so it is never refused for them.

An invitation its person deleted is held, for this table, as the invitation it
was: the inbox keeps when it was signed and its fingerprint (What a delete
leaves, below). It counts for neither limit, so a later one that takes its place
is new to both.

The instance holds nothing to the format's two caps on what a person is shown,
200 characters of title and 64 of name, because both are inside the sealed box.
The person's Aleph cuts the title and checks the card when it opens the box
([shared-node.md](shared-node.md), The caps). The instance's part is the size of
the box and of the document, and the wraps. It reads their shape with no secret:
each is for a key of its own, one is for the person, and there are at most 17.
A list that breaks the first two rules is `malformed`. The instance can't tell
whether a wrap's key is a computer of the person's, and a wrap made for a key
that isn't only lets that key read what the sender wrote.

### The two requests

Reading an inbox and deleting from it each take a request that a computer signs,
with the proof a block carries. A request is never kept, and the instance answers
each one once.

| Document                        | Purpose        | Body                                                                    | Who may sign                                     |
| ------------------------------- | -------------- | ----------------------------------------------------------------------- | ------------------------------------------------ |
| Request to read an inbox        | `inbox-read`   | `read`: `{ v, domain, person, asked_at, nonce }`                        | A computer of `person`.                          |
| Request to delete an invitation | `inbox-delete` | `delete`: `{ v, domain, person, from, room, sent_at, asked_at, nonce }` | A computer of `person`, or a computer of `from`. |

`person` is whose inbox it is. `domain` is the instance's, so a request made for
one instance is of no use on another. `asked_at` is when the request was signed.
`nonce` is 64 lowercase hex characters chosen at random for each request, so two
requests signed in the same second are two documents. In a request to delete,
`from`, `room` and `sent_at` name one invitation: the one from that sender for
that room that was signed at that time. A request made after reading an
invitation therefore never deletes a later one that took its place.

The check of each answers `malformed` when the value isn't an object whose body
is an object with an integer `v`, then `unknown-version` when `v` isn't 1, then
`malformed` when the shape is wrong or the body has no canonical form. Then it
checks the signature against its proof with the removals the reader knows
(`bad-statement`, `wrong-device`, `bad-signature`, `removed`), and answers
`wrong-person` when the person who vouches for the device isn't `person`, nor
`from` in a request to delete. The fingerprint of a request is the SHA-256 of the
canonical JSON of its body.

The instance judges a request in this order: its check, with the removals it
holds for the signer's person; the body's `person`, and for a delete its `from`
and `room`, equal the path's (`address-mismatch`); `domain` is the instance's
(`wrong-domain`); `asked_at` is at most five minutes ahead of the clock
(`ahead-of-clock`) and at most five minutes behind it (`expired`). Then, in one
transaction, the person must go by a name here (`not-registered`), and the
instance must not have answered this request before (`replayed`). It notes the
request's fingerprint until five minutes after `asked_at`. From then on the
same request is `expired`, so the note can go and a copy of a request is of no
use at any time.

A read then answers every invitation in the inbox, each as the bytes that were
verified, in the order they arrived. It answers the whole inbox at once, which
`invitations_per_inbox` keeps small.

**A read notes the computer that signed it.** A phone, or a second computer
approved with the code words, may sign nothing else on the instance, and
`readDevices` would never list it, so no sender would wrap an invitation for it.
So the instance keeps the device statement of a request to read that it
answered, as it keeps the statement of a block's signer, and the statement
counts toward the person's `bytes_per_author`. A read is never refused for
quota: when the statement would take the person past their bytes it is left
out, and the read is answered all the same. A request the instance refused
notes nothing. A computer listed this way opens the invitations made after its
first read. For one made before, it has no wrap, and another of the
person's computers passes it the key (What Aleph does with an inbox). A delete removes the invitation it names
and answers `deleted`, or `unchanged` when the inbox holds none from that sender
for that room, or holds one signed at another time.

The sender may delete an invitation as well as the person, so that someone who
shared a node by mistake, or took the person out of it again, can take the
invitation back. It also frees the sender's count of `invitations_per_sender`,
which an invitation nobody reads, or one its person deleted, would otherwise
hold for good.

### What a delete leaves

A person who declines a node deletes the invitation, and the sender must go on
seeing "hasn't accepted yet" (`docs/plans/network-1-people.md`). A person who
blocks a sender deletes each of that sender's invitations in the same way, and
the sender must learn nothing from it (What Aleph does with an inbox, below). If
a delete removed everything, the sender could ask the instance: the same invitation left again would answer `stored`
where it had answered `unchanged`. So the two deletes differ.

The person's delete drops the invitation's document and keeps its address, its
`sent_at` and its fingerprint. What is kept is served to nobody and takes no
place in the inbox, and it keeps its place in the sender's count. The person's delete of an invitation they deleted before answers
`unchanged`.

The sender is answered from what is kept exactly as from the invitation. The
same invitation again is `unchanged`, an earlier one is `stale`, another of the
same `sent_at` is `conflict`, and a later one is `stored` and is in the inbox
again. The sender's own delete answers `deleted` and removes what is kept too,
as it removes an invitation.

The sender's count is why what is kept keeps its place there. A sender who has
`invitations_per_sender` waiting is refused one more, and if a person's delete
freed a place, the next one would be stored and show the delete. So a declined
invitation holds one of the sender's places until the sender deletes it, as an
unread one does. The inbox's own count drops at once: a sender who meets a full
inbox learns from it only that some invitation went, and not whose. What is kept goes when the sender deletes it, when the
person leaves the instance and when the operator bars the sender.

Ana's desktop asks for her inbox on `aleph.example`:

```json
{
  "read": {
    "v": 1,
    "domain": "aleph.example",
    "person": "0ae8ccf2384f5b3192c27f0cb4a6e8119aee0fd2ceb8557d6b5240c0f8ac9013",
    "asked_at": "2026-12-24T11:59:30Z",
    "nonce": "f7bd77229ef196ffffce5b2f7dbd2e738163450c87f6f4798241e94caf88f4e7"
  },
  "sig": "93356f5e30cdbc0b943441eac08efb5b86919a8e00920a9a62bfc3d1b7029a944c5f1dcb05200df778327e8250377eec72b4b3abaa5a4110277f364f21ef1a09",
  "signer": { "device": "a19e243b68c894969618de08a73f0b0eb26cab4b5e8d6de3f3fde13fd2638051", "statement": { … } }
}
```

### Waiting for a change

Without this route a person hears of a node shared with them at their Aleph's
next read, which with Network closed and nothing else shared can be five minutes
away (What Aleph does with an inbox, below). `waitInbox` lets their Aleph keep
one request open at their own instance, which the instance answers the moment
something changes in the inbox. It is a long poll over plain HTTP, so it passes
through any proxy that passes the other routes, and it needs no connection kept
by anything but the request itself.

**The mark.** Every inbox has a mark, a whole number that starts at 0 and that
the database raises by one in the same transaction as each change to the
person's inbox: an invitation stored, one stored in place of another, one the
person or its sender deleted, the inbox removed when its person leaves, and the
invitations of a key the operator barred. A trigger on the `inbox` table does
it, so no path that changes an inbox can leave the mark behind. The mark is
never lowered, and it means nothing outside its own instance. A refused
invitation leaves it as it was, because its transaction is undone.

**The request.** `POST /v1/people/{person}/inbox/wait`, with the body of a
request to read the inbox (The two requests, above). It is signed and judged
exactly as a read is: its check, the path's person, the domain, the clock, the
person's name here and a second sending, with the same codes. A request
answered here is noted as answered, so it can't be sent again to wait or to
read. The query's `after` is the mark the computer saw last, a whole number of
at most 16 digits, and a wrong form answers `malformed`. The wait notes no
computer as a reader: the read that follows it does.

**The answer.** The instance compares the mark with `after`:

| What it finds                                   | When it answers                | Answer                            |
| ----------------------------------------------- | ------------------------------ | --------------------------------- |
| no `after`, or a mark other than `after`        | At once.                       | `{"result":"changed","mark":<m>}` |
| the mark is `after`, and it changes in the wait | Within a second of the change. | `{"result":"changed","mark":<m>}` |
| the mark is `after` for the whole wait          | Once the wait's time is up.    | `{"result":"quiet","mark":<m>}`   |
| the person already holds the most waits         | At once, holding nothing.      | 403 `over-quota`                  |

`<m>` is the mark as the instance read it when it answered. The answer carries
no invitation. A computer told `changed` reads the inbox with `readInbox`, which
stays the one route that serves an inbox and notes its reader, and then opens
the next wait with that mark as `after`. Anything that lands between the answer
and the next wait has already raised the mark past `after`, so the next wait
answers at once, and nothing is missed between two waits. A computer that just
started knows no mark: its first wait answers at once, and the read it makes
then covers whatever arrived before it.

A client that hangs up ends its wait, and the instance sends nothing. An
instance from before this route answers `not-found` at its path, which is how a
client knows to read at its own pace alone.

**How long a wait is held.** 25 seconds, unless the operator sets
`ALEPH_INBOX_WAIT_SECONDS` from 1 to 50. A proxy between a person and the
instance cuts a request whose answer is silent for longer than its idle
timeout, and a cut wait reads as a failure, which the client backs off from.
The common timeouts are 30 seconds (HAProxy's usual `timeout server`, and
Heroku's router before the first byte), 60 seconds (nginx's
`proxy_read_timeout`, an AWS load balancer's idle timeout) and 100 seconds
(Cloudflare). 25 seconds stays under all of them with room for a slow network.
An operator who knows their proxy waits longer can set up to 50, and a client
gives a wait 65 seconds before it gives up. A wait is held by a timer of the
instance's own process, so a clock that jumps neither ends one early nor keeps
one past its time.

**How it notices.** Through the database, with nothing in memory shared between
two requests (CLAUDE.md, rule 9). While it holds a wait, the instance reads the
person's mark once a second with a lookup by its primary key, and answers when
it differs from `after`. Two processes of one instance over one database would
answer alike.

**How many.** A person may hold 16 waits at once, unless the operator sets
`ALEPH_INBOX_WAITS_PER_PERSON` from 1 to 1,000. Every computer of the person
holds one, and an invitation is wrapped for at most 16 computers beside the
person's own key, so a person's Aleph needs no more. Only a computer of the
person can sign the request, so the count holds back that person's own
computers, a client with a fault among them, and nobody else. It is kept in the
database too: each wait is a row of `inbox_waits` until its end, written in the
transaction that notes its request. A wait that ends early, at a change or when
its client hangs up, deletes its row. One that ran its time leaves a row that
has already expired, which the next wait's transaction deletes, and so does the
row of an instance that stopped in the middle of a wait. An expired row counts
for nothing.

**What it costs.** For each wait opened: the check of two signatures, and one
transaction of three small writes (the request's note, the expired notes and
rows deleted, the wait's row). For each second a wait is held: one lookup of the
mark, which in SQLite's WAL mode takes no lock that a write waits on. A wait
that ends early adds one delete. A computer opens a wait about every 25 seconds,
2.4 a minute, so a thousand computers open 40 a second between them and the
instance reads a thousand marks a second, a few milliseconds of work each second. A
change costs the instance nothing more than the trigger's one write in the
transaction that makes it.

The two numbers of a wait are not in the answer of `/v1/instance`, because a
client needs neither: it learns of the route by asking it, and of the wait's
time by its answer.

### What Aleph does with an inbox

The instance sets no pace, so the routine is the client's. This is the one Aleph's desktop app follows, and the
one its phone app is to follow.

**When it reads.** A person's Aleph reads their inbox:

- when its wait at their instance answers `changed` (Waiting for a change,
  above), which is how a node shared with them shows within a second or two,
  with Network closed and nothing else shared;
- when it starts, when a workspace opens, and when the person takes a handle;
- when the computer wakes from sleep, and when a line to a relay comes up,
  which is how it learns that the network is back;
- when the person opens Network, and every 30 seconds while Network shows;
- when a relay says the person was named in a room (`granted`,
  [shared-node.md](shared-node.md)). A relay says so only over a line that is
  open for another node, so this is the quick path for someone who already
  shares something. The invitation may reach the instance a moment after the
  relay's word, so a read that doesn't find it is followed by three more, 1, 3
  and 8 seconds apart;
- every 5 minutes otherwise.

A read that reaches no instance is tried again after 15 seconds, then at twice
that each time, up to the 5 minutes. Someone with no handle has no inbox, and
their Aleph asks nothing.

**How it waits.** The desktop keeps one wait open while the computer is awake
and the person goes by a handle at their instance. A `changed` answer is
followed by a read and then the next wait, with the answer's mark as `after`,
and a `quiet` one by the next wait at once. A wait that fails (no instance
reached, `unavailable`, an answer of the wrong shape, `over-quota`, a clock too
far off) is tried again after 15 seconds, then at twice that each time, up to
the 5 minutes. An instance that answers `not-found` or `method-not-allowed` at
the route doesn't offer it: the five-minute read and the other reads above
stand alone, and the route is asked again at the next start and wake.
`not-registered` ends the waits until the person goes by a handle there again.
While the computer sleeps its Aleph runs nothing, so it sends nothing. When it
wakes, the wait it held is given up, since its line most likely died in the
sleep, and a new one is opened at once, beside the read the wake makes. Two
reads a wait leads to are a second apart at the least, so an instance that
answers `changed` again and again is read once a second at most. The reads above
all go on as before, and a wait never stands in for one: the five-minute read
stays for an instance without the route, and for anything a wait could miss.

Every computer of a person reads on its own, so a thousand people with one
computer each ask about 3.3 times a second between them. A read answers the
whole inbox. One invitation is about 2,000 bytes with a few wraps, and an inbox
empties as its person answers, so a read is a few thousand bytes for most
people. A request field for "only what is new" would save little of that, so
the read has none. One would be an addition to the signed request, with vectors
of its own.

**Who deletes, and when.**

| What happened                                                      | Who deletes | When                                                                                                                                 |
| ------------------------------------------------------------------ | ----------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| The person accepted the node.                                      | The person. | Once the node is open on one of their computers, so a failed accept loses none.                                                      |
| The person declined it.                                            | The person. | At once. The next read on each of their other computers no longer shows it.                                                          |
| The person blocked the sender.                                     | The person. | At the block, and at each read after it that finds an invitation from the sender. Each is held back on the person's computers first. |
| The sender reads the person's accept in the room's log.            | The sender. | At once, which frees the place a person's delete kept.                                                                               |
| The sender took the person out of the node, or stopped sharing it. | The sender. | At once.                                                                                                                             |

**What a block holds back.** A block can be undone: what the blocked person
shared, before the block and during it, shows again when they are unblocked.
The invitations can't wait in the inbox for that. Two blocked senders with
`invitations_per_sender` invitations each would fill an inbox of
`invitations_per_inbox`, and nobody else's invitation would be taken until an
unblock. So the person's Aleph holds each invitation back on their own
computers and then deletes it, with the person's delete. The sender is answered
as after a decline, and the address keeps its place in the sender's count (What
a delete leaves), so the sender can't tell a block from a decline or from
silence. The place in the inbox is free at once.

An invitation is held back as the instance held it: the signed document, with
its sealed box. The title and the sender's card are someone else's words, and
they stay in that box, which only the person's computers open. A computer checks
and opens a held invitation exactly as one read from the inbox, when its sender
is unblocked and never before. A computer with no wrap of its key holds an
invitation back all the same, for the person's other computers to open.

The desktop keeps them in two places. In app data, in the identity's folder
(`inbox-held.json`), because the inbox belongs to the person, whichever
workspace is open. In the open workspace's folder, under `.aleph/inbox-held/`,
because the person's list of who is blocked travels there too
(`.aleph/people.json`), and the block and what it held back must reach their
other computers together. Each read of the inbox reads both again. The folder
holds one file for each invitation, and the file's name says everything that can
differ between two computers:

| File                             | Holds                                                            |
| -------------------------------- | ---------------------------------------------------------------- |
| `<address>-<sent>-held.json`     | The invitation, as JSON on one line.                             |
| `<address>-<sent>-answered.json` | `{ "v": 1 }`. The person answered it, or its node is open there. |

`<address>` is the first 32 hex characters of the SHA-256 of the person's key,
the sender's key and the room's key, as lowercase hex joined by single spaces.
`<sent>` is the 14 digits of the invitation's `sent_at`. A name is written once,
with the same text whichever computer writes it, so two computers that write at
the same moment make two files or the same file, and a folder sync merges them
one by one with nothing to resolve. Any computer of the person's writes there,
whether or not it writes the workspace's other files. For one address the later
`sent` holds, and at one `sent` the answer holds. A computer that sees a file
something else holds over removes it, and one that holds an entry the folder
lacks writes its file again, so a sync that drops a file loses nothing. An
answered file stays, a few bytes with nothing of the invitation in it, because a
computer that was away may still hold the invitation and would bring it back.

While the block stands, a held invitation shows nowhere and counts nowhere. Once
the sender is unblocked it is a request like any other. Accepting follows its
room, and once the node is open the file is marked answered, with no delete
owed, since the invitation left the inbox at the block. Declining marks it
answered too, which holds on each of the person's computers. Blocking the sender
again hides what is still held.

What is held from one sender is bounded twice. The instance holds a sender to
`invitations_per_sender` places, and each deleted invitation keeps its place
until the sender deletes it. A sender who takes theirs back can leave new ones,
so the desktop also keeps only the latest 100 held from one sender.

**The phone.** Until this was built, the note for the phone said to keep a block
on the phone and delete nothing. A phone that blocks someone, or reads an
invitation from someone blocked, now does what the desktop does. It writes the
invitation's `held` file into the workspace's `.aleph/inbox-held/` first, and
sends the person's delete only once the file is written. It reads that folder
with each read of the inbox, shows the held invitations of anyone unblocked, and
writes the `answered` file when the person answers one. A phone that can't write
the folder deletes nothing, and leaves the invitation for a computer that can.

A delete that reaches no instance is kept by the computer that owes it and sent
again at each start, wake and read. The sender's Aleph leaves an invitation once
the room's log holds the person's grant, because the relay admits nobody
before that. An instance that doesn't take the invitation is asked again after
30 seconds, then at twice that each time, up to 30 minutes, and at each start
and wake. Only the computer that named the person leaves the invitation and
takes it back.

A computer approved after an invitation was made has no wrap of its key, and it
knows no instance to read. The person's other computers pass it both in a signed
note in the workspace's folder ([shared-node.md](shared-node.md), A key passed
between a person's computers), and it shows the request from then on. One of them
has to be on once, after the invitation arrived and after the approval. While
something waits, each computer looks at the folder every 15 seconds.

**A node the person accepted on another computer.** That computer's log brings
the node's room, so an invitation to it asks them nothing here: their Aleph
follows the room as it reads the invitation, and the invitation is deleted as
after an accept. A relay's `granted` for such a room is followed at once, with
no read. Someone taken out of a node, or who left it, holds no room for it, so
sharing it with them once more is a request like the first one, beside the copy
they keep, which has ids of its own (`docs/plans/kept-copy.md`). Sharing a node
with someone who has no handle reaches nobody by the inbox, and Aleph offers no
such person in the Share window.

### A barred key

An operator bars a key by an order, `list` on `barred` (The operator, below). From
the next request the instance answers `barred` to every invitation that key
sends, and the order deletes the invitations the key left before. The bar is on leaving
invitations alone: a barred key that has a name here keeps its name, its blocks
and its own inbox. The operator finds a sender's key, with the handle and the
domain it stated, in the `inbox` table of `instance.db`
([SELF-HOSTING.md](../../packages/api/SELF-HOSTING.md)).

Keys are free to make. The two counts bound what an inbox costs the instance and
what one key can do, and a bar ends one key. None of them stops someone who makes
a new key for every invitation, which is the work of the rate limit at the proxy,
and of the person's Aleph, which shows a request from someone new apart and lets
the person block its sender.

## The links

A node that people share can have a private link, which opens it to view or to edit
([shared-node.md](shared-node.md), The link). The node's own log is on a relay and says
who can open the node. The instance keeps a copy of the one document a reader needs, the
link's answer, so that the link opens while every computer of the owner's is off. It is
never sent the part of the link after the `#`, so it can't open what it serves.

### The write

`keepLink` takes a body, `keep`, beside two documents the node's key signed and, for a
release, its sealed bytes:

| Member   | What it is                                                                                                                                                      |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `keep`   | `v` 1, the instance's `domain`, the owner `person`, the `node`'s id, the `room`, and in `answer` the SHA-256 of the answer's canonical JSON, its `sig` included |
| `sig`    | A signature over `keep` by a device of `person`, for the purpose `link-keep`                                                                                    |
| `signer` | That device's proof                                                                                                                                             |
| `open`   | The room's open                                                                                                                                                 |
| `answer` | The link's answer                                                                                                                                               |
| `sealed` | The release's sealed bytes as base64, only with an answer that opens a release                                                                                  |

The owner's computer signs because the node's key can't say whose a node is. Anyone can
make a room whose open names Ana as its owner and one of her nodes, and such a room must
take neither her link's address nor her quota.

A write is judged in this order, and the first step that fails gives the answer:

1. Its shape is a write's (`malformed`, `unknown-version`).
2. The signature and its proof, with the removals the instance holds for the person
   (`bad-statement`, `wrong-device`, `bad-signature`, `removed`), and `person` is who
   vouches for the device (`wrong-person`).
3. `open` and `answer` are documents of `room`, signed by its key (`malformed`,
   `bad-signature`), and the ones `keep` names (`address-mismatch`).
4. `sealed`, where it is there, is base64 without a spare character, and its SHA-256 is
   the answer's `digest` (`malformed`).
5. `open` and `answer` are each at most `block_bytes` (`too-large`).
6. `person` and `node` are the path's (`address-mismatch`), and `domain` is this
   instance's (`wrong-domain`).
7. The answer's `issued_at` is at most five minutes ahead of the clock
   (`ahead-of-clock`).
8. In one transaction: the person holds a name here (`not-registered`), the device wasn't
   removed meanwhile (`removed`), the node isn't taken down (`taken-down`, unless the
   answer opens nothing), the answer stands over the room's last one (`stale`), a release
   has its sealed bytes here or in the write (`malformed`), and the owner's quota has
   room (`over-quota`).

### Which answer stands

The instance keeps where each room stands: the `turn`, the `seq` and the `audience` of the
last answer it took. An answer for a higher turn stands over one for a lower turn. Within
a turn only an answer for the same audience can follow, and there the higher `seq` holds,
then the one that opens nothing, then the lower `sig`. These are the rules a reader of the
room's log follows, so the log and the instance end at the same answer in whatever order
the two hear them.

`stale` carries `link`, which holds the `turn`, the `seq` and the `audience` the room
stands at. The owner's computer reads from it what to sign next.

An address opens one room. When the owner keeps an answer of another room of theirs for
the same node, the earlier room's answer is dropped, and that room keeps where it stood.

### What a closed link leaves

An answer that opens nothing closes the link. The instance deletes the open, the earlier
answer and the release, and keeps where the room stands for good. So whoever copied an old
answer can't put it back. A closed link, a node that never had one and a person the
instance doesn't know all answer `not-found`.

A link can be closed here though it never opened here. An answer that was still on its way
then arrives too late.

Leaving the instance drops what every link of the person's opens, and keeps where each
room stood. The same answer is taken again if the person comes back.

### What Aleph does with a link

The computers of the owner's that hold the node's key compare the room's log, their keys
and the instance each time they have read the log to its end, and after each document of
theirs the relay took. Each adds the first thing that is missing and compares again, so a
start on either finishes what a stop left:

1. **The instance opens the node by an answer for another audience than the one that
   holds.** It is sent an answer that opens nothing, for the audience that holds.
2. **The room's key was given to someone who may no longer read**, or was sealed for a link
   that no longer opens the live node. A new epoch starts. It doesn't wait for the
   instance, which may be out of reach.
3. **The link edits, and no answer holds the key of the room's epoch.** One is signed for
   the log, once the relay took the epoch.
4. **The instance's answer isn't the one that holds.** It is sent.
5. **The link views, and no answer opens a release, or the instance lacks its bytes.** A
   release is made from the blocks a public one would hold now, and sent with its answer. The
   answer is said in the log once the instance has taken both, so an answer there is one whose
   bytes the instance was given. A computer that stopped in between finds the answer here at
   its next start, and says it in the log.

A reset of a link that views sends the release the old link opened, sealed again under a new
key. That write ends the old link and opens the new one, and nothing that changed in the node
since is released. A new release is made only where the instance no longer serves the old one.

A release has to fit one request with the third that base64 adds. Aleph reads `request_bytes`
first, and sends nothing that is longer: the link then opens nothing.

No answer reaches the instance before the relay took its audience. When the instance
answers `stale` at the same turn and audience, the answer is signed again above its `seq`.
When it stands at a turn or an audience the log doesn't hold, because the relay was put
back to an older copy, the owner's audience is said again in a turn above it. An instance
out of reach is asked again after a minute.

## The operator

An instance has one operator at most: the person who looks after it, known by
their key. They change who may take a handle, who may open a room in the relay,
whom no inbox here hears from and three limits, while the instance runs.

Nobody runs a new instance. While that is so it prints a code in its log at each
start, 32 lowercase hex characters made of 128 random bits, and keeps only its
SHA-256. `claim-code`, typed on the server, makes another at any time, and a new
code replaces the one before it. A claim that holds the code makes its person the
operator in the place of any other, puts their key on the list for `handles`,
keeps the statement of the device that signed it and uses the code up, in one
transaction. Whoever can read the server's log or type on the server can
therefore become the operator, and nobody else can.

| Document                 | Purpose          | Body                                                              | Who may sign            |
| ------------------------ | ---------------- | ----------------------------------------------------------------- | ----------------------- |
| Claim of an instance     | `operator-claim` | `operator_claim`: `{ v, domain, person, code, asked_at, nonce }`  | A computer of `person`. |
| An order to the instance | `operator-order` | `operator_order`: `{ v, domain, person, order, asked_at, nonce }` | A computer of `person`. |

Both are requests like those of the inbox (The two requests, above), with the
same check and the same five minutes around the clock. After the clock, and in
one transaction with what it changes, a claim's code must be the one that waits
(`wrong-code`). An order's `person` must be the operator (`not-operator`), and
the instance must not have done this order before (`replayed`). A copy of a claim
is of no use, because its code is used up.

An `order` is one of these:

| Order                                                | What it does                                                                                                                                           |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `{ "do": "read" }`                                   | Changes nothing.                                                                                                                                       |
| `{ "do": "set", "rule", "value" }`                   | Sets a rule. `handles` and `rooms` take `listed` or `open`. `blocks_per_author`, `bytes_per_author` and `rooms_per_person` take a whole number from 1. |
| `{ "do": "list", "list", "subject" }`, or `"unlist"` | Puts the key `subject` on `handles`, `rooms` or `barred`, or takes it off. Doing it twice changes nothing the second time.                             |
| `{ "do": "free-name", "name" }`                      | Lets someone else take a handle, below.                                                                                                                |

Each answers the rules and the three lists as they then stand, so an app needs no
second request. A key taken off `handles` keeps the handle it holds. A lower
limit deletes nothing: it refuses the next write that would pass it.

`free-name` answers `not-found` for a name nobody took, and `conflict` while the
person who goes by it has a block published here or a private link that opens a
node, whose addresses hang from the name. Otherwise the name goes back to being one nobody took. When it was the name
they went by, their profile and inbox go with it, they no longer have a name
here, and a claim of theirs signed before that moment, or before the freed claim
itself when that was dated later, is refused as `stale`. Anyone can read an old
claim from the instance, so without this rule anyone could send it again.

## Errors

Every answer that isn't a success is `{ "error": { "code", "message" } }`. The
message is one English sentence for a developer. An app shows its own words,
chosen by the code. `item` is present when a write of several documents fails on
one of them, and names the list and the place in it
(`{ "list": "publish", "index": 0 }`), or `{ "list": "profile" }` for the card.
`taken-down` comes with `takedown`, `withheld` with `removal`, `unpublished` with `tombstone` and `released`
with `release`, so a reader can verify why. `stale` comes with `link` when a write of a
link is refused (The links, above).

| Status | Code                     | Message                                                                                                     |
| ------ | ------------------------ | ----------------------------------------------------------------------------------------------------------- |
| 400    | `malformed`              | The request or a document in it doesn't have the documented shape.                                          |
| 400    | `unknown-version`        | The document's version is one this instance doesn't know.                                                   |
| 400    | `address-mismatch`       | The document names another address than the URL.                                                            |
| 400    | `wrong-domain`           | The document was made for another instance.                                                                 |
| 403    | `bad-statement`          | The device's statement doesn't verify.                                                                      |
| 403    | `wrong-device`           | The statement vouches for another device.                                                                   |
| 403    | `bad-signature`          | The signature doesn't verify.                                                                               |
| 403    | `removed`                | The device that signed this was removed by its person.                                                      |
| 403    | `no-grant`               | The signer isn't the author and carries no grant.                                                           |
| 403    | `bad-grant`              | The grant doesn't let this signer publish for this author.                                                  |
| 403    | `wrong-author`           | Only a device of the author's own key may sign this.                                                        |
| 403    | `wrong-person`           | The device that signed this belongs to another person than the document needs.                              |
| 403    | `barred`                 | This instance's operator has barred the sender's key.                                                       |
| 403    | `taken-down`             | This instance's operator took the block down.                                                               |
| 403    | `inbox-full`             | The inbox holds the most invitations it may.                                                                |
| 403    | `not-registered`         | The author or person has no name on this instance.                                                          |
| 403    | `registration-closed`    | This instance gives names only to keys its operator listed.                                                 |
| 403    | `not-operator`           | Only this instance's operator may order that.                                                               |
| 403    | `wrong-code`             | That isn't the code this instance waits for.                                                                |
| 403    | `over-quota`             | A limit this instance sets for one key is reached: addresses, bytes, names, removals, invitations or waits. |
| 403    | `name-reserved`          | This name is reserved on this instance.                                                                     |
| 403    | `too-many-names`         | The author already holds the most names an author may hold here.                                            |
| 404    | `not-found`              | Nothing is at this address.                                                                                 |
| 405    | `method-not-allowed`     | This address doesn't answer this method.                                                                    |
| 409    | `stale`                  | The instance holds something signed later, or at the same time, at this address.                            |
| 409    | `conflict`               | The instance holds another version signed at the same second.                                               |
| 409    | `name-taken`             | The name belongs to another key.                                                                            |
| 409    | `withheld`               | The block is held and can't be served, because the device that signed it was removed.                       |
| 409    | `replayed`               | The instance has answered this request before.                                                              |
| 410    | `unpublished`            | The block was unpublished.                                                                                  |
| 410    | `released`               | The author has left this instance.                                                                          |
| 413    | `too-large`              | The request or a document in it is over this instance's limit.                                              |
| 415    | `unsupported-media-type` | The body must be JSON, sent as application/json.                                                            |
| 422    | `ahead-of-clock`         | The document's time is more than five minutes ahead of this instance's clock.                               |
| 422    | `expired`                | The request's time is more than five minutes behind this instance's clock.                                  |
| 500    | `internal`               | The instance failed. The fault is on its side.                                                              |
| 503    | `unavailable`            | The instance can't answer at the moment.                                                                    |

Every route can also answer `malformed`, `not-found`, `method-not-allowed`,
`unsupported-media-type`, `too-large`, `internal` and `unavailable`. The OpenAPI
document lists each route's other codes under its statuses. `unavailable` means
that the database was busy, and asking again later can work. An address that
exists answers `method-not-allowed` for another method, with an `allow` header.

## Limits

The instance's operator sets the limits, and `/v1/instance` tells them. The
variable names and their defaults are in
[SELF-HOSTING.md](../../packages/api/SELF-HOSTING.md). Rate limits are the job of
the proxy in front of the instance.

| Limit                    | Default     | What it counts                                                                                                                                                                                                                                                             | Past it          |
| ------------------------ | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| `block_bytes`            | 1,048,576   | The canonical bytes of one document: a block, a tombstone, a release record, a card, a claim, a request to leave, a removal, or the open and the answer of a link.                                                                                                         | `too-large`      |
| `request_bytes`          | 8,388,608   | The bytes of a request's body.                                                                                                                                                                                                                                             | `too-large`      |
| `items_per_write`        | 1,000       | The documents in one write. It can't be set above 1,000.                                                                                                                                                                                                                   | `malformed`      |
| `blocks_per_author`      | 100,000     | The addresses one author uses, unpublished ones included.                                                                                                                                                                                                                  | `over-quota`     |
| `bytes_per_author`       | 536,870,912 | The bytes of everything stored for one key: blocks, tombstones, release records, the card, the claims, the request to leave, what the links of its nodes open and the device statements noted for it.                                                                      | `over-quota`     |
| `names_per_author`       | 5           | The names one author holds, former and released ones included.                                                                                                                                                                                                             | `too-many-names` |
| `removals_per_person`    | 100         | The removals one person holds. Removals don't count toward `bytes_per_author`, so a full quota never stops someone from reporting a stolen computer.                                                                                                                       | `over-quota`     |
| `invitation_bytes`       | 12,288      | The canonical bytes of one invitation left in an inbox. Its sealed box is held to 4,096 bytes and its wraps to 17 whatever this is set to. The fullest invitation those allow is 10,177 bytes, so a lower number refuses some invitations to a person with many computers. | `too-large`      |
| `invitations_per_inbox`  | 200         | The invitations one inbox holds. It can't be set above 1,000, because a read answers the whole inbox.                                                                                                                                                                      | `inbox-full`     |
| `invitations_per_sender` | 100         | The invitations one sender's key holds on the instance, counted across every inbox.                                                                                                                                                                                        | `over-quota`     |

A member of a shared node is charged for the statement of their own computer. An
invitation counts toward nobody's `bytes_per_author`: the two counts and its size
bound it.

**An older instance tells fewer limits.** An Aleph talks to instances that
different people run at different versions. So the seven limits of the first
instances are always in the answer, and every limit added since is optional in
it: a client takes an answer without one, and reads what its absence means. The
three of the inbox come together. An instance that has an inbox always tells all
three, and an instance that tells none of them has no inbox: it answers
`not-found` on the inbox's routes, and a client leaves no invitation there and
reads none. A limit added to this answer later is optional in the same way.

A count over its limit refuses only a change that raises it. A write is judged on
the counts it would leave, and it is accepted when no count it leaves is both
over its limit and higher than before. Taking things away is never refused for
quota: a request to leave, and a tombstone that replaces a block the author
holds, each with the statement of the computer that signed it. So an author above
a limit that the operator lowered can always unpublish and leave.

## The page

`GET /@{name}/{id}` answers HTML, and `GET /assets/{file}` answers the stylesheet,
the faces and the script the pages name. Such a file's name holds a fingerprint of what is in
it, so its `cache-control` lets a browser keep it for a year. `HEAD` answers the same
headers, and a `POST` or a `PUT` to either answers 404.

A page that shows a tag's colour names a second stylesheet,
`/assets/tints-{form}/{sets}.css`. `{form}` is eight hex digits that change when the
way a colour is written does, and `{sets}` are the colours in use, split by commas:
each is a word of the palette or six hex digits, and the colours of a row with
several tags are joined by hyphens, such as `3a7bd5,green,green-purple`. The
instance writes the sheet from the address alone, and the same year's cache holds
for it. An address with more than 64 sets, with more than 8 colours in one, with a
colour it doesn't know or with another form answers 404. What a page holds past
those bounds is drawn with no colour.

The page shows the block and up to 1,000 nodes of its tree, with its properties,
each node's icon, task box, tags, one-line note and code header where the block
has them, and a line such as "Published by Ana Lima (@ana@aleph.example) on 23 December
2026." The name comes from the card when the instance holds one it can serve, and
the handle is always shown, because a page is where a stranger arrives. A page that
shows a published block runs no script and loads nothing but its stylesheets and its faces. Its `link`
header and a `<link rel="alternate">` name the block's JSON.

| State                                     | Status | What the page says                                                                    |
| ----------------------------------------- | ------ | ------------------------------------------------------------------------------------- |
| Found                                     | 200    | The node, its rows, who published it and "This node as JSON".                         |
| A former name                             | 301    | It redirects to the same id under the current name.                                   |
| Unpublished                               | 410    | When it was unpublished.                                                              |
| Withheld                                  | 409    | That the node can't be shown until its author publishes it again.                     |
| Taken down                                | 403    | That the people who run the instance took it down, and when. It doesn't say why.      |
| No such node, or a name in the wrong form | 404    | That there is no published node at the address.                                       |
| No such name                              | 404    | That nobody on the domain goes by that name.                                          |
| The author left                           | 410    | That the name is no longer on the domain, and where they moved when the release says. |

Every state but the first asks search engines to leave the page out. A successful
page may be cached and has to be checked again each time, and no other answer is
kept. Every answer carries `access-control-allow-origin: *`, so a page on another
site can read it, and an `OPTIONS` request answers 204.

**An address that may be a private link's.** The instance can't know that someone came by a
private link, because what follows the `#` stays in the browser. So where a name holds no
published node at the id, and where it holds an unpublished one, the page names one script
and says whose the address is: the person's key, their handle, their name when the instance
shows one, and the id. All of it is in the address or public, and it is the same whether a link
exists or not. With no link after the `#` the script does nothing. With one it asks for
[what the link opens](#the-links), opens it in the browser and draws the node as a published
one is drawn. What it asks for depends on nothing it finds there, so it names no address of
colours and asks for every face by name. Its policy lets it ask its own instance alone and
write no markup from a text (`script-src 'self'; connect-src 'self';
require-trusted-types-for 'script'; trusted-types 'none'`, over the policy of every page).

For a link that lets people edit, the script asks the relay for
[the copy someone's Aleph left there](shared-node.md#the-reading-copy), and says under the node when
it was made and by whose Aleph. Its policy lets it do so only where the relay is at the page's own
address. Elsewhere, and where the relay has no copy that passes, the page offers to open Aleph.

A block with more rows than one page holds is read through several. `?from={n}`
passes over the block's first `n` own rows, counted in the order of `children`, and
a value that isn't a whole number from 0 to 1,000,000 counts as 0. A page that left
some of the block's own rows out links to the next ("Show the next rows"), and one
that starts past the first links back ("Show the first rows") and names the address
without `from` as its `canonical` one. A row whose own rows were left out holds a link
to its own page in their place, when at least one of them is published.

Every piece of text a stranger wrote is escaped. A web link becomes a link only
when its scheme is `http` or `https`, and any other shows as written. A link to a
block of the same author that is published here goes to that block's page, and
any other link to a block shows its label as text.

## The vectors

`packages/shared/fixtures/instance-vectors.json` holds 36 cases of the four
documents, 9 tombstones, 10 release records (`node_releases`), 11 claims and 6 releases, and 17 cases of the inbox's
two requests, 9 requests to read (`inbox_reads`) and 8 to delete
(`inbox_deletes`), and 19 of the operator's, 7 claims (`operator_claims`) and 12
orders (`operator_orders`), all made with the parties of `signed-block-vectors.json`. Every claim is made for `aleph.example` at
`2026-12-23T10:00:00Z`, every request to unpublish is signed at
`2026-12-23T11:00:00Z`, every release record at `2026-12-23T10:30:00Z` or fifteen minutes later, every request to leave (`releases`) at `2026-12-24T09:00:00Z` and every request
about an inbox at `2026-12-24T11:59:30Z`. Each case
holds `name`, `says`, `signed`, `removals` and `expect`. A case that passes also
holds `author`, `signer`, `fingerprint`, `canonical_hex`, which is the body's
canonical JSON, and `signing_hex`, which is the exact bytes its signature covers.
The cases hold every reason of the eight checks. In a case of a request, `author`
is the person whose inbox it is and `signer` the person whose computer signed,
which differ when a sender takes an invitation back.

A second implementation runs each case's check with its `removals`, compares the
verdict with `expect`, and for a case that passes compares `author`, `signer`,
`fingerprint`, `canonical_hex` and `signing_hex`. It checks the signatures in the
file, and it doesn't have to make the same ones. The 67 block cases and the 44
card cases of `signed-block-vectors.json` hold the other two documents, and
[signed-block.md](signed-block.md) says how to use them. The invitation's own
cases are the `invitations` of `shared-node-vectors.json`
([shared-node.md](shared-node.md)). The routes are
described by [instance-api.json](instance-api.json), and the reference tests send
all the cases to them.

## The engine

A card's name rules read Unicode 17.0, and NFC is the one thing they read from
the engine that runs them ([signed-block.md](signed-block.md), One Unicode
version). The instance therefore refuses to start on an engine whose Unicode is
older than 17.0, or on a Node older than 24.

## Not yet

- **Publishing in release builds.** The desktop publishes in the builds that have
  identity. Opening it in a release build waits for a limit on the rate of requests.
- **The page's design**, which is a piece of work of its own.
- **Moving to another instance, leaving one and changing a handle in the app.**
  The routes above accept all three, and the app offers none of them yet.
- **A node left out of its author's public list**, which only people with its
  link would find. It may follow if people ask for it.
- **Reading other people's blocks (N5).** A name resolves through
  `/.well-known/aleph.json`, and a reader verifies what it reads with the block's
  check and the signer's removal. N5 decides whether to follow a release's
  `moved_to`, how a domain that serves a static well-known file names its
  instance, and what is cached.
- **The inbox in the app.** The instance takes invitations and serves them, and the
  desktop app leaves none and reads none yet. Until it does, a share reaches a person
  through the relay of their own instance
  ([shared-node.md](shared-node.md), Not yet).
- **An invitation that ends by itself.** An invitation stays in an inbox until
  the person or its sender deletes it, or the person leaves the instance. What a
  person's delete leaves of one stays as long.
- **The sender's handle, checked by the instance.** The instance keeps the
  handle and the domain a sender states and asks nobody whether they are that
  key's. The person's Aleph asks the handle's instance before it shows them.
- **Shared nodes (phase 4).** The relay that carries a room's changes, the
  framing of a change's envelope, the grant that lets a person write to a room,
  how a grant is taken back, and who may take a shared node off an instance.
- **Files and images,** in a stage of their own after N4: how a block names one,
  the signed upload, where the bytes live and how they are served safely.
- **Phase 5.** A name that moves to another key, an operator's override, the
  exchange between instances and how long a request to unpublish has to be kept.
