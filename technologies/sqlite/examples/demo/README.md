# Demo: notes that work offline

An app keeps notes on several devices. Every device has its own SQLite file and can read and write at any time, also on a plane. When there is a network, the devices exchange their changes through a small server. The demo shows that no edit is lost or applied twice, whoever crashes at whatever moment.

The rules are explained in [Module 11 § 4.4](../../modules/11-edge-and-distributed-sqlite.md#44-offline-first-sync-with-your-own-log). This page describes the program.

## Run it

You need Node.js 26. There is nothing else to start, because SQLite is a part of every process. From the track directory:

```bash
npm ci
mise exec -- npm run demo:e2e
```

The [test](e2e.test.ts) starts and kills real processes and takes about 15 seconds.

To play with it, open two terminals. The first one is the server:

```bash
node examples/demo/server.ts /tmp/server.db 4220
```

The second one plays two devices that edit the same note without a network:

```bash
cd examples/demo
node notes.ts /tmp/phone.db write plan 'first version'
node notes.ts /tmp/phone.db sync
node notes.ts /tmp/laptop.db sync
node notes.ts /tmp/phone.db write plan 'edited on the phone'
node notes.ts /tmp/laptop.db write plan 'edited on the laptop'
node notes.ts /tmp/phone.db sync
node notes.ts /tmp/laptop.db sync
```

The last command shows both texts. Stop the server between two commands and see that writing still works. At the end, stop the server and delete `/tmp/server.db`, `/tmp/phone.db` and `/tmp/laptop.db` with their `-wal` and `-shm` files.

## Architecture

```mermaid
flowchart LR
    subgraph P["Phone"]
        N1["notes.ts"] --> D1["device.ts"]
        D1 --> F1[("phone.db")]
    end
    subgraph L["Laptop"]
        N2["notes.ts"] --> D2["device.ts"]
        D2 --> F2[("laptop.db")]
    end
    D1 -->|"sync.ts: POST /sync"| H["server.ts"]
    D2 -->|"sync.ts: POST /sync"| H
    H --> T["store.ts"] --> F3[("server.db")]
    T --> R["11-sync-log.ts: decide()"]
```

| File | Role |
| --- | --- |
| [`database.ts`](database.ts) | Opens a file with the right settings and runs transactions |
| [`store.ts`](store.ts) | The log on the server and the newest version of every note |
| [`server.ts`](server.ts) | HTTP and the check of the input |
| [`device.ts`](device.ts) | Confirmed notes, pending changes and the view that joins them |
| [`sync.ts`](sync.ts) | Sends and fetches until both sides know everything |
| [`notes.ts`](notes.ts) | The app on the command line |
| [`11-sync-log.ts`](../ts/lib/11-sync-log.ts) | The decision about each change, shared with the checked model |

## One request does both directions

The device sends its oldest pending changes and its place in the log. In one transaction, the server puts the changes into the log and reads up to 100 entries after that place. The device asks again until it has them all, so its own changes also come back. Only this removes them from `pending`:

```mermaid
stateDiagram-v2
    [*] --> Pending: write, in one transaction with the number n
    Pending --> Pending: request or answer lost, app killed
    Pending --> Confirmed: the change comes back in the log
    Confirmed --> [*]
```

The user sees the view `visible`. It takes the newest pending text of a note, or else the confirmed one:

```sql
WITH newest AS (SELECT note, text, max(n) FROM pending GROUP BY note)
SELECT note, text FROM newest WHERE text IS NOT NULL
UNION ALL
SELECT note, text FROM confirmed
WHERE text IS NOT NULL AND note NOT IN (SELECT note FROM newest);
```

The column `text` stands beside `max(n)` without being grouped. SQLite documents that it then comes from the row with the maximum ([Module 03 § 8.1](../../modules/03-sql-dialect-and-features.md#81-bare-columns-in-aggregates)). PostgreSQL would refuse the query.

## What can go wrong

| Problem | What happens | Test |
| --- | --- | --- |
| The answer gets lost | The device sends the same numbers again, and the server ignores them | `"a lost response does not repeat or lose a change"` |
| The server is killed | The open transaction disappears as a whole, and the devices repeat it | `"killing the server again and again loses nothing and repeats nothing"` |
| The app is killed | Every saved change is in its file | `"killing the app keeps every change that it has confirmed to the user"` |
| The user writes during a request | The new change has a higher number and stays pending | `"an edit during a running request is not lost"` |
| Two devices edit one version | The second text becomes a copy | `"two edits of the same version leave both texts, the later one as a copy"` |
| One device deletes, one edits | The edit stays | `"an edit survives a deletion that did not know it, in both orders"` |
| Somebody copies the file of a device | One of the two takes a new name | `"a copied device file gets a name of its own, and both keep their notes"` |
| The server gets an old backup | It refuses devices that know a later log | `"a device notices a server that was restored from an old backup"` |
| The power fails | `synchronous = FULL` has written every confirmed commit to the disk | `"server and device flush every commit to the disk"` checks the setting. A test cannot cut the power |

The last point matters more here than in most programs. With `synchronous = NORMAL`, a power cut can take the last commits of the server away. The devices have already removed these changes from `pending`, so they would not send them again, and no other device would ever see them. On a device, the counter would go back, and one number would stand for two different edits.

The property test runs random edits, lost answers and edits during a request on the SQL and on the checked model at the same time. Both must show the same notes and the same log after every step.

## Limits

- There is no sign-in and no encryption. Everybody who reaches the server reads and writes all notes.
- The log is never shortened. A new device reads all of it, 100 entries per request.
- A conflict is decided for the whole note. The program does not merge two texts line by line.
- After the server was restored from an old backup, a person must decide what happens. The devices keep their notes, but they stop synchronizing with this server.
- Nothing tells a device that there is news. It must ask.
- The server is one process on one host. Use Litestream for a continuous backup ([Module 11 § 3.2](../../modules/11-edge-and-distributed-sqlite.md#32-what-litestream-adds)).
