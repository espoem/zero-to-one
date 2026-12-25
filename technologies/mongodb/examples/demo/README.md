# Demo: a product catalogue

A shop shows products in several colours, finds them by words and conditions, and sells the pieces that it has. The demo shows how the search page stays current, how an order takes all of its pieces or none, and what happens when a program or the primary is killed.

## Run it

You need Node.js 26 and a container engine with about 3 GiB of free memory. From the track directory:

```bash
npm ci
mise exec -- npm run demo:e2e
```

The command starts MongoDB and its search process, runs [the test](e2e.test.ts) and removes everything. It takes about a minute, and longer the first time, because it downloads the images. The ports 4000, 4001 and 27400 to 27402 must be free. If your Compose is a separate program, set `COMPOSE=docker-compose`.

To play with it yourself, start the parts by hand:

```bash
docker compose -f examples/demo/docker-compose.yml up -d --wait
cd examples/demo
node setup.ts
node projector.ts &
node shop.ts &
curl 'localhost:4000/search?q=lamp&maxPrice=5000'
curl localhost:4000/products/oslo
curl -X PUT localhost:4000/orders/first -d '{"customer":"ann","lines":[{"product":"oslo","sku":"oslo-black","count":2}]}'
curl -X PUT 'localhost:4000/products/oslo/prices/oslo-black?cents=3900'
```

## Architecture

```mermaid
flowchart LR
    C["Customers"] -->|"HTTP"| S["shop.ts, any number of copies"]
    S -->|"orders and prices"| P[("products, orders")]
    P -->|"change stream"| J["projector.ts, one copy"]
    J -->|"one row for each product"| L[("listings")]
    S -->|"search"| L
    L -->|"change stream"| M["search process"]
    L -->|"asks for the matching rows"| M
```

| File | Role |
| --- | --- |
| [`shop.ts`](shop.ts) | HTTP service. It has no state of its own, and it checks what comes in |
| [`orders.ts`](orders.ts) | An order as one transaction |
| [`search.ts`](search.ts) | Words, conditions, counts and pages |
| [`projector.ts`](projector.ts) | Calculates the rows of the search page from the products |
| [`setup.ts`](setup.ts) | Creates the rules for products, the search index and six products |
| [`config.ts`](config.ts) | The shape of the documents and the settings of the client |
| [`stack/`](stack/) | Starts three members of a replica set and the search process |

## The documents

| Collection | One document is | Written by |
| --- | --- | --- |
| `products` | A product with all its variants: colour, price in cents, stock | The shop |
| `orders` | An order with the prices at that moment. Its `_id` comes from the customer's program | The shop |
| `listings` | One row of the search page: all colours, the lowest price, whether anything is left | The projector |
| `positions` | How far the projector has read | The projector |

`listings` contains nothing new. If the position is missing, the projector builds all rows again. The test removes the position, adds a wrong row, and expects it to disappear.

## The way of the projector

```mermaid
stateDiagram-v2
    [*] --> Build: no position is stored
    [*] --> Follow: a position is stored
    Build --> Follow: all rows are written, then the position
    Follow --> Follow: rows of the changed products, then the position
    Follow --> Build: the oplog no longer has the position
```

The position is always stored last. After a crash the projector repeats the last step. This is harmless, because it does not apply the change itself. It only reads which product has changed, and calculates the row from the product as it is now.

## The decisions

| Problem | Decision | Price |
| --- | --- | --- |
| A page shows a product with all colours | The variants are inside the product ([Module 03](../../modules/03-data-modeling.md)) | A product can have at most 100 variants, and every order of a product changes the same document |
| Two customers take the last piece | The condition and the change are one operation on one document ([Module 02](../../modules/02-reading-and-writing.md)) | None |
| An order has several products | A transaction takes all pieces or none ([Module 07](../../modules/07-transactions-and-guarantees.md)) | Orders of the same product conflict, and one of them runs again |
| The answer gets lost, and the program sends the order again | The ID comes from the program, and the transaction looks for it first ([Module 07](../../modules/07-transactions-and-guarantees.md)) | The same ID with other content returns the first order without a warning |
| The search page needs one row for each product | A separate collection, kept current by a change stream ([Module 10](../../modules/10-change-streams-and-time-series.md)) | A new price appears after about a second |
| Words in other forms, wrong letters, counts for each brand | The search process ([Module 11](../../modules/11-search-and-vector-search.md)) | One more process with its own memory and its own copy of the data |
| A program writes a negative price | The database checks every product ([Module 03](../../modules/03-data-modeling.md)) | A change of the structure must also change the rule |
| Somebody sends `{"$ne": null}` in place of a name | The shop accepts only text there ([Module 12](../../modules/12-security-and-encryption.md)) | Each input needs its check |
| The primary fails | Confirmed writes are on two members, and the clients repeat ([Module 08](../../modules/08-replication.md)) | Each write waits for a second member |

The search page may be a little old, but an order never depends on it. An order always checks the stock in `products`.

## Traps that the tests found

**Thirty seconds of old results.** After the primary was killed, a new one was elected within about two seconds, and orders worked again. The search page, however, stayed old for 30 seconds. The change stream of the driver continues by itself, but first it tries to close its cursor on the dead server. It waits for this server as long as `serverSelectionTimeoutMS` allows, and the default is 30 seconds. With 5 seconds the page was current about six seconds after the crash. The lesson: the time until the primary is back is not the time until all your programs are back. Measure both.

**A loop that never ended.** The projector collects changes, because writing the same row once for ten changes is cheaper than ten times. The first version collected until no change was waiting, or until 500 different products had changed. The shop has six products. During steady sales the collection never ended, and the page never changed. The same loop also read one change too many and forgot it, while its position said that the change was done. Now a collection ends after 500 changes or one second, and the loop asks for the limit before it reads. The lesson: test a program that follows changes with a long backlog and with changes that never stop.

## What is left out

There is no login, so anybody can order and change prices. The programs connect without a user and without TLS, and all three members share one container; [Module 12](../../modules/12-security-and-encryption.md) and [Module 08](../../modules/08-replication.md) show the real way. There must be only one projector: of two, the slower one could write an older row over a newer one. The shop has no payment, and nobody can cancel an order.
