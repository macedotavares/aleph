# Running your own instance

An instance is the server that keeps what people publish from Aleph. It stores each published node as a signed block, serves it at its address as a web page and as JSON, and gives names to the keys that publish. It never signs anything itself. Everything it serves is public, and its API lists everything an author has published. People publish to it from the Aleph app, and a program that speaks the API can use it too.

The instance is one program with one database file, which makes a small server with a local disk enough to run it. It's under the GNU Affero General Public License, version 3 or later (see [LICENSE](LICENSE)).

## Running it with Docker

You need Docker with Compose, a domain that points at the server, and a proxy in front that handles TLS.

1. Clone the repository and go to its root folder.
2. Copy `.env.example` to `.env`.
3. In `.env`, set `ALEPH_PUBLIC_ORIGIN` to the address people will reach the instance at, such as `https://aleph.example`. If you've changed the code, set `ALEPH_SOURCE_URL` to where your version is offered.
4. Run `docker compose up -d --build`.
5. Say who may take a handle. `docker compose exec instance node instance.mjs list handles <key>` lets one key, and The operator below has the rest.

The instance listens on `127.0.0.1:3001`, so only the server itself and your proxy can reach it. `curl http://127.0.0.1:3001/v1/instance` answers its domain, its limits and the address of its source. Its log is in `docker compose logs instance`, with one line for each request that says the method, the route, the status and the time it took.

The instance refuses to start without `ALEPH_PUBLIC_ORIGIN`. It also refuses without `ALEPH_DATA_DIR` or `ALEPH_SOURCE_URL`, and when a variable holds a value it can't use. It writes one message to the log that names every variable that is wrong.

## TLS

The instance speaks plain HTTP, so TLS comes from a proxy in front of it. With [Caddy](https://caddyserver.com), which gets and renews the certificate by itself, this is the whole configuration. The `encode` line compresses the pages, which for a long node can be near a megabyte:

```
aleph.example {
	encode zstd gzip
	reverse_proxy 127.0.0.1:3001
}
```

If your proxy limits the size of a request, it has to allow at least `ALEPH_MAX_REQUEST_BYTES`. The instance has no rate limit of its own, so set one at the proxy before you open registration to anyone.

## Variables

A variable set to nothing counts as not set. With Compose, `docker-compose.yml` fixes `PORT`, `HOST` and `ALEPH_DATA_DIR` for the inside of the container, so changing those three in `.env` has no effect there.

| Variable                           | Default                                                                                                                                    | What it does                                                                                                                                                                                                                                                         |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ALEPH_PUBLIC_ORIGIN`              | none, required                                                                                                                             | The address people reach the instance at: a scheme and a host with no path. It must be `https` unless the host is `localhost` or `127.0.0.1`. The host is the instance's domain. Choose it before anyone takes a name, because each name is claimed for this domain. |
| `ALEPH_DATA_DIR`                   | none, required                                                                                                                             | The folder that holds the database, `instance.db`.                                                                                                                                                                                                                   |
| `ALEPH_SOURCE_URL`                 | none, required                                                                                                                             | Where the source of the running code is offered, which section 13 of the licence asks of a service. The instance tells it to anyone who asks.                                                                                                                        |
| `PORT`                             | `3001`                                                                                                                                     | The port the instance listens on.                                                                                                                                                                                                                                    |
| `HOST`                             | `127.0.0.1`                                                                                                                                | The interface it listens on. The container sets `0.0.0.0`.                                                                                                                                                                                                           |
| `ALEPH_RESERVED_NAMES`             | `abuse,admin,administrator,aleph,help,hostmaster,info,instance,moderator,official,postmaster,root,security,staff,support,system,webmaster` | Names nobody may take, separated by commas. Setting the variable replaces the whole list.                                                                                                                                                                            |
| `ALEPH_MAX_BLOCK_BYTES`            | `1048576` (1 MiB)                                                                                                                          | The largest signed document the instance stores, such as a block or a profile card.                                                                                                                                                                                  |
| `ALEPH_MAX_REQUEST_BYTES`          | `8388608` (8 MiB)                                                                                                                          | The largest body of a request.                                                                                                                                                                                                                                       |
| `ALEPH_MAX_NAMES_PER_AUTHOR`       | `5`                                                                                                                                        | How many names one author may hold, counting former ones.                                                                                                                                                                                                            |
| `ALEPH_MAX_ITEMS_PER_WRITE`        | `1000`                                                                                                                                     | How many blocks one request may publish or unpublish. The instance refuses to start above 1,000.                                                                                                                                                                     |
| `ALEPH_MAX_REMOVALS_PER_PERSON`    | `100`                                                                                                                                      | How many removed devices one person may report to the instance.                                                                                                                                                                                                      |
| `ALEPH_MAX_INVITATION_BYTES`       | `12288` (12 KiB)                                                                                                                           | The largest invitation to a shared node that someone may leave in a person's inbox. The fullest one Aleph makes is 10,177 bytes. See The inbox below.                                                                                                                |
| `ALEPH_MAX_INVITATIONS_PER_INBOX`  | `200`                                                                                                                                      | How many invitations one person's inbox may hold. The instance refuses to start above 1,000, because an inbox is read in one answer.                                                                                                                                 |
| `ALEPH_MAX_INVITATIONS_PER_SENDER` | `100`                                                                                                                                      | How many invitations one sender may have waiting on the instance, across every inbox.                                                                                                                                                                                |
| `ALEPH_INBOX_WAIT_SECONDS`         | `25`                                                                                                                                       | How long the instance holds a person's request to hear of a change in their inbox, from 1 to 50 seconds. Keep it under your proxy's idle timeout for a response. See The inbox below.                                                                                |
| `ALEPH_INBOX_WAITS_PER_PERSON`     | `16`                                                                                                                                       | How many of those requests one person may hold at once, from 1 to 1,000. Each of their computers holds one.                                                                                                                                                          |
| `ALEPH_RELAY`                      | `off`                                                                                                                                      | With `on`, the instance also runs the relay that carries shared nodes between the people they're shared with, at `/v1/relay` on the same port. See The relay below.                                                                                                  |
| `ALEPH_RELAY_MAX_RECORD_BYTES`     | `1048576` (1 MiB)                                                                                                                          | The largest change the relay stores.                                                                                                                                                                                                                                 |
| `ALEPH_RELAY_MAX_CHECKPOINT_BYTES` | `16777216` (16 MiB)                                                                                                                        | The largest checkpoint, a whole shared node in one piece, the relay stores.                                                                                                                                                                                          |
| `ALEPH_RELAY_MAX_ROOM_BYTES`       | `67108864` (64 MiB)                                                                                                                        | How many bytes one shared node may take on the relay. A checkpoint frees the changes it covers.                                                                                                                                                                      |
| `ALEPH_RELAY_MAX_MEMBERS`          | `64`                                                                                                                                       | How many people one shared node may be shared with, its owner included.                                                                                                                                                                                              |
| `ALEPH_RELAY_MAX_JOINED`           | `500`                                                                                                                                      | How many people may ever join one shared node by one link, those who left since among them. Resetting the link starts the count again.                                                                                                                               |
| `ALEPH_RELAY_MAX_KNOCKS`           | `16`                                                                                                                                       | How many requests to join one shared node may wait for its owner's answer.                                                                                                                                                                                           |
| `ALEPH_RELAY_MAX_KNOCK_BYTES`      | `4096` (4 KiB)                                                                                                                             | The largest request to join.                                                                                                                                                                                                                                         |
| `ALEPH_RELAY_DELAY_MS`             | `0`                                                                                                                                        | A wait before each delivery, for measuring on a developer's machine. The instance refuses to start with it unless `ALEPH_PUBLIC_ORIGIN`'s host is `localhost` or `127.0.0.1`.                                                                                        |

If you lower a limit below what an author already holds, that author can still unpublish and leave.

## Taking a node down

If someone publishes a node that has no place on your instance, take it down by the address of its page. Run these where your `docker-compose.yml` is, while the instance runs:

```sh
docker compose exec instance node instance.mjs takedown https://aleph.example/@name/id --reason "Why, for its author" --note "Anything for yourself"
docker compose exec instance node instance.mjs takedowns
docker compose exec instance node instance.mjs let-back https://aleph.example/@name/id
```

The node goes at once, with every node under it. Its page then says that the people who run your instance took it down, and on which day. Its author sees the same in Aleph with your reason, and can't publish it again until you let it back. The instance's API answers the reason to anyone who asks, so write nothing in it that is for the author alone. The note stays in your database, and `takedowns` shows it to you.

`let-back` puts the node on its address again as it was last published. A node that also sat under another public node goes from there too, and comes back with this one.

A node that people open by a private link is taken down the same way, by the part of its link before the `#`. Your instance holds such a node sealed and can't read it, so you learn what it says only from whoever reports it.

The author can still publish something else, or the same text as a new node. To stop an author altogether, there is no command yet.

## The operator

The operator is the person who looks after the instance. Until someone is, the instance prints a new code in its log at each start, and whoever claims the instance with that code becomes its operator. `claim-code`, below, prints another at any time. Using it replaces the operator, which is how you get back in after losing your key.

Who may take a handle, who may share, the keys you bar and three limits aren't in `.env`. You change them while the instance runs, and a change holds from the next request. Run these where your `docker-compose.yml` is, each after `docker compose exec instance node instance.mjs`:

| Order                                                         | What it does                                                                                                                                                                                                             |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `claim-code`                                                  | Prints a code that makes whoever claims this instance its operator. It works once.                                                                                                                                       |
| `rules`                                                       | Prints the rules, and how many keys each list holds.                                                                                                                                                                     |
| `set handles listed` or `open`                                | Who may take a handle. With `listed`, which is where an instance starts, only the keys listed for `handles` may. With `open`, anyone may, which makes the instance a public hosting service that you have to look after. |
| `set rooms listed` or `open`                                  | Who may share a node through the relay. With `listed`, the keys listed for `rooms` and everyone who holds a handle here may. With `open`, anyone may.                                                                    |
| `set blocks_per_author <number>`                              | How many addresses one author's published nodes may use, 100,000 at first. An unpublished node keeps its address.                                                                                                        |
| `set bytes_per_author <number>`                               | How many bytes the instance stores for one author, 536,870,912 (512 MiB) at first. Removals of devices don't count.                                                                                                      |
| `set rooms_per_person <number>`                               | How many nodes one person may share through the relay, 100 at first.                                                                                                                                                     |
| `list handles <key>`, `list rooms <key>`, `list barred <key>` | Adds one key or several to a list. A key is 64 lowercase hexadecimal characters. Someone barred can leave no invitation here, and those they left are deleted.                                                           |
| `unlist handles <key>`, and the same for the others           | Takes keys off a list. Someone who holds a handle keeps it.                                                                                                                                                              |
| `free-name <name>`                                            | Lets someone else take a handle. It is refused while whoever holds it has a node published here.                                                                                                                         |

## The inbox

Everyone who holds a name on your instance has an inbox there. When someone shares a node with one of them, the sender's Aleph leaves an invitation in that inbox, and the person's Aleph reads it and shows the request. The sender can be on any instance or on none, so anyone on the internet can leave an invitation. The instance can read who sent it and for which shared node. The title and the rest are sealed for the person it's for.

Three limits hold what this costs you: the size of one invitation, how many an inbox holds, and how many one sender may have waiting across all inboxes. A sender who reaches their limit is refused until an invitation of theirs is deleted, by them or by the person it was for.

To stop one sender, bar their key with `list barred <key>` (The operator, above). You find the key in the `inbox` table of `instance.db`, with the handle and the domain the sender stated, which the instance hasn't checked:

```sh
sudo sqlite3 "$(docker volume inspect -f '{{ .Mountpoint }}' aleph_instance_data)/instance.db" \
  "SELECT sender, handle, domain, count(document) FROM inbox GROUP BY sender ORDER BY count(document) DESC LIMIT 20"
```

A row with no `document` is what the instance keeps of an invitation that its person deleted, so that the sender can't tell it was deleted. The query above leaves those rows out of its count.

A key costs nothing to make, so someone who makes a new key for every invitation passes both counts and the bar. Limit the rate of `PUT` requests under `/v1/people/` at your proxy if that happens.

Each person's Aleph also keeps one request open at `/v1/people/<key>/inbox/wait`, which the instance answers the moment their inbox changes, so a node shared with them shows within a second or two. The instance holds such a request for `ALEPH_INBOX_WAIT_SECONDS`, 25 seconds unless you set another number, and answers it then if nothing changed, so each computer asks about every 25 seconds. Your proxy has to let a response stay silent that long: Caddy does by default, and nginx does up to its `proxy_read_timeout` of 60 seconds. If a rate limit at your proxy counts these requests, allow each of a person's computers at least six a minute, which leaves room for its other reads of the inbox.

## The relay

With `ALEPH_RELAY=on`, the instance also carries shared nodes: the Aleph app of each person a node is shared with connects to `wss://` and the instance's domain at `/v1/relay`, and the relay passes each change on to the others. Every change is sealed before it leaves a person's computer, so the relay stores numbered pieces it can't read. It checks who may send them, and every app checks each piece again. It keeps the latest checkpoint of each shared node and the changes after it, in its own file, `relay.db`, beside `instance.db`. What people's carets show while they type passes through it and is never stored.

Your proxy has to pass WebSocket upgrades on to the instance, which Caddy does by itself. The relay holds `relay.db` alone while it runs, so another program that opens the file is told it is locked. Backing it up, below, copies it with the instance's own order.

The relay also runs alone, without an instance, from `packages/relay` with `node_modules/.bin/tsx src/index.ts`. It then reads the same `ALEPH_RELAY_*` variables, `PORT` (default `3002`), `HOST`, `ALEPH_DATA_DIR` for its folder and `ALEPH_PUBLIC_ORIGIN` for the address people reach it at, and two variables of its own, since it has no operator: it opens rooms only for the keys in `ALEPH_RELAY_KEYS`, separated by commas, unless `ALEPH_RELAY_OPEN` is `open`. `ALEPH_RELAY_MAX_ROOMS` is how many rooms one person may open, 100 unless set. With `back-up` after the command, it asks the relay that runs on that folder for a copy of `relay.db`. One data folder serves one relay: a second one started on it refuses to start.

## Where the data lives

The data folder must be on a local disk. Never put it on a network share, in a synced folder or in an Aleph workspace, because SQLite's file locks aren't safe on the first two and a sync could copy the database while the instance writes to it. The instance refuses to start when the folder, or a folder above it, holds a `home.org`, which is how it recognises a workspace.

With Compose, the folder is `/data` inside the container and a volume called `instance_data` outside it. Docker puts the name of the clone's folder in front, so in a folder called `aleph` the volume is `aleph_instance_data`.

## Backing it up

The instance keeps two databases: `instance.db`, and `relay.db` when the relay is on. A plain copy of a running instance's files can hold a half-written state, so use one of these two ways.

**Ask the instance for a copy while it runs.** The first command writes a sound copy of each database into the folder `backup` inside the data folder, and the second takes them out of the container:

```
docker compose exec -T instance node instance.mjs back-up
docker compose cp instance:/data/backup/. ./aleph-backup
```

Each run replaces the copies of the run before, so give what you keep a date of its own. The data folder needs room for a second copy of both files. When a database can't be copied, the command says why and ends with an error, and the earlier copy of that database stays, so have your script stop there. People can go on using the instance meanwhile.

**Stop the instance and copy the files.** Leave out the line for `relay.db` if the relay was never on.

```
docker compose stop instance
docker compose cp instance:/data/instance.db ./instance.db
docker compose cp instance:/data/relay.db ./relay.db
docker compose start instance
```

### Restoring a copy

Stop the instance and put each copy back in the data folder under its own name, `instance.db` or `relay.db`. Remove any file beside it with the same name and `-wal` or `-shm` at its end, and make sure the container's user (`node`, id 1000) can write the files. Then start the instance.

You can go back to an older copy of `relay.db`. The apps of the people who share a node notice it when they next connect, and send the relay what the copy lacks: changes, people added or removed, and nodes that stopped being shared. Until the app of someone who knew of a removal has connected again, the relay lets the removed person follow that node. A change comes back only from a computer that has it, so a copy of the file as it was just before you restored is worth keeping until people have been back.

## Updating

Take a backup first, because the new version may change the database and an older version can't read it afterwards. Then run these at the repository's root. Requests fail for a few seconds while the instance restarts.

```
git pull
docker compose up -d --build
```

## Running it without Docker

You need Node 24 or later and pnpm 9. At the repository's root, these commands install what the instance needs, bundle it into one file and start it:

```
pnpm install --frozen-lockfile --filter @aleph/api... --ignore-scripts
pnpm --dir packages/api bundle
node packages/api/dist/instance.mjs
```

The instance reads its variables from the environment and opens no `.env` file itself, so set them in whatever starts it.
