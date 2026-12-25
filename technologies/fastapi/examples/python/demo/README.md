# Demo: reading documents

People upload text files. A worker reads them page by page and counts the words. The browser sees the progress live. The demo shows what happens when a program is killed, when a worker comes back too late, when a document kills its workers, and when the database goes away.

## Run it

You need [mise](https://mise.jdx.dev/) and a container engine with about 1 GiB of free memory. From the track directory:

```bash
mise install
mise exec -- npm run demo:e2e
```

The command installs the Python packages, starts PostgreSQL, runs [the test](e2e.py) and removes everything. It takes about a minute, and longer the first time, because it downloads the image. The ports 8310, 8311, 55434 and 55435 must be free. If your Compose is a separate program, set `COMPOSE=docker-compose`.

To play with it yourself, start the parts by hand:

```bash
docker compose up -d --wait
cd examples/python
export DEMO_DATABASE_URL=postgresql+psycopg://postgres:postgres@127.0.0.1:55434/postgres
export DEMO_PAGE_PAUSE=PT0.5S # half a second for each page, so that you can watch
uv run python -m demo.create_tables
uv run python -m demo.api &
uv run python -m demo.worker &

ID=$(curl -s --retry 10 --retry-connrefused -F file=@demo/e2e.py localhost:8000/documents | uv run python -c 'import json,sys; print(json.load(sys.stdin)["id"])')
curl -N "localhost:8000/documents/$ID/events"
curl "localhost:8000/documents/$ID"
```

## Architecture

```mermaid
flowchart LR
    C["Browser"] -->|"file"| A["api.py, any number of copies"]
    A -->|"document and first event, one transaction"| D[("PostgreSQL")]
    D -->|"next document, with a lease"| W["worker.py, any number of copies"]
    W -->|"progress and result"| D
    D -->|"signal: look again"| A
    A -->|"events"| C
```

| File | Role |
| --- | --- |
| [`api.py`](api.py) | Upload, result, live progress, health checks |
| [`worker.py`](worker.py) | Takes documents, reads them and stores the result |
| [`database.py`](database.py) | The tables and everything that changes them |
| [`feed.py`](feed.py) | Listens for signals of the database and wakes up the streams |
| [`settings.py`](settings.py) | Settings from the environment, checked at the start |
| [`create_tables.py`](create_tables.py) | Creates the tables. Runs before the others |
| [`e2e.py`](e2e.py) | Starts everything, breaks it in ten ways and checks the result |

It also uses the code of the modules: the [lease](../lib/job_lease.py) from Module 10 and the [server with a quiet stop](../apps/deployed.py) from Module 13.

## The way of a document

```mermaid
sequenceDiagram
    participant B as Browser
    participant A as API
    participant D as PostgreSQL
    participant W as Worker
    B->>A: POST /documents
    A->>D: insert the document and event 1
    A-->>B: 202 and the address
    B->>A: GET /documents/ID/events
    W->>D: take the document for some time
    loop each page
        W->>D: event with the progress, more time
        D-->>A: signal
        A->>D: read the new events
        A-->>B: event
    end
    W->>D: result, state and last event together
    A-->>B: event "done"
```

## The decisions

| Problem | Decision | Price |
| --- | --- | --- |
| The same file comes twice, or an answer gets lost | The hash of the content is unique. A second upload gets the id of the first | Two people with the same file share one result |
| A worker dies | It has the document only for some seconds and asks for more time with each page | The next worker begins at page 1 again |
| A worker was only slow and comes back | Each attempt has a number, and an old number may not write | One more lock for each page |
| A document kills each worker | After three attempts, it has failed. The same upload again gives it three more, and the attempt number goes on, so that a late worker stays out | It takes some time until somebody knows |
| The connection of a stream breaks | Events have the numbers 1, 2, 3, … per document. The browser sends the last one | Events stay in the database |
| The browser is connected to another process than the worker writes for | The signal of the database goes to all processes | One extra connection for each process |
| A signal gets lost | It says only "look again", and each stream also looks every five seconds | Some queries without a result |
| The process must stop | The streams end first. The browser connects again when the old process no longer answers | The demo needs its own server class, and the progress stands still for some seconds |

## What the test does

| Check | What must be true at the end |
| --- | --- |
| `one_document` | All events arrive in order, and the result is right |
| `the_same_upload_many_times` | 100 times four uploads at once: always 202, always one document |
| `bad_uploads` | Too large, not a text, incomplete or cut: nothing is stored |
| `an_api_process_dies_during_a_stream` | The stream goes on at the other process, without a gap |
| `a_worker_dies` | Another worker finishes the document with attempt 2 |
| `a_worker_comes_back_late` | Its writing is refused, and no event is added |
| `a_document_that_kills_its_workers` | It ends as failed, and the next document is read. A second upload opens it again |
| `a_long_queue_and_new_uploads` | 400 old documents and all new ones are done |
| `a_quiet_stop` | The stream moves to the other process, and the worker finishes its document |
| `the_database_goes_away` | 503 instead of a hanging request, and everything goes on by itself |

## What is missing

This is an example and not a product. These parts are left out on purpose:

- **Sign-in and rights.** Everybody can read each document whose id they know. [Module 07](../../../modules/07-authentication-and-scopes.md) shows how to add them.
- **Limits per client.** See [Module 08](../../../modules/08-errors-middleware-and-limits.md#6-limits-for-clients).
- **Migrations.** `create_tables.py` cannot change existing tables. See [Module 06](../../../modules/06-sqlalchemy-sessions-and-migrations.md#7-migrations-with-alembic).
- **Large files.** The content is in the database, so the limit is 1 MiB. Larger files belong into an object store.
- **Cleaning.** Old documents and events are never deleted.
- **An alarm.** `GET /queue` shows how long the oldest open document has been waiting. Nobody looks at it yet.
- **A page.** After a 503, for example without a database, `EventSource` does not connect again. A page must then open a new one.
