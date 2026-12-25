# MongoDB Cheatsheet

MongoDB 9.0. The commands work in `mongosh`; a version in brackets says since when.

## Look around

| Task | Command |
| --- | --- |
| Databases, collections | `show dbs`, `show collections`, `use shop` |
| One document | `db.orders.findOne({ _id: 1 })` |
| Type of a field | `db.c.aggregate([{ $project: { t: { $type: '$price' } } }])` |
| Find values of a wrong type | `db.c.find({ price: { $type: 'string' } })` |
| Size of a document | `db.c.aggregate([{ $project: { bytes: { $bsonSize: '$$ROOT' } } }])` |
| Size of a collection | `db.c.stats()`: `size` is without compression, `storageSize` is on disk |
| Version | `db.version()` |
| Cache | `db.serverStatus().wiredTiger.cache` |

## Read and write

| Task | Command |
| --- | --- |
| One array element meets several conditions | `{ items: { $elemMatch: { sku: 'a', count: { $gt: 5 } } } }` |
| Change matching array items | `$set: { 'items.$[i].state': 'sent' }` with `arrayFilters: [{ 'i.state': 'open' }]` |
| Keep only the last 100 entries | `$push: { log: { $each: [entry], $slice: -100 } }` |
| Calculate from old values | `updateOne(filter, [{ $set: { total: { $add: ['$a', '$b'] } } }])` |
| Take one job | `findOneAndUpdate({ state: 'waiting' }, …, { sort, returnDocument: 'after' })` |
| Go on after an error | `insertMany(docs, { ordered: false })` |
| Several collections | `client.bulkWrite([{ name, namespace, … }])` (8.0) |
| Limit on the server | `find(…).maxTimeMS(500)` |
| Next page | filter by the last sort values, then `limit` |

## Model and rules

| Task | Command |
| --- | --- |
| Add rules | `db.runCommand({ collMod: 'c', validator: { $jsonSchema: { … } }, validationLevel: 'moderate' })` |
| Only log violations | `validationAction: 'warn'` |
| Find invalid documents | `db.c.find({ $nor: [{ $jsonSchema: { … } }] })` |
| Guarantee valid documents (9.0) | `collMod` with `prepareConstraintValidationLevel: true`, then with `validationLevel: 'constraint'` |
| Read the rules | `db.getCollectionInfos({ name: 'c' })` |
| Delete by age | `db.c.createIndex({ until: 1 }, { expireAfterSeconds: 0 })` |
| View | `db.createView('staff', 'employees', [{ $project: { salary: 0 } }])` |
| Sorted by `_id` on disk | `db.createCollection('c', { clusteredIndex: { key: { _id: 1 }, unique: true } })` |

## Indexes

| Task | Command |
| --- | --- |
| Equality, sort, range | `createIndex({ customer: 1, day: 1, total: 1 })` |
| Unique, if the field exists | `createIndex({ email: 1 }, { unique: true, partialFilterExpression: { email: { $type: 'string' } } })` |
| Any field under a path | `createIndex({ 'attributes.$**': 1 })` |
| Count the uses | `db.c.aggregate([{ $indexStats: {} }])` |
| Hide, show, drop | `hideIndex('name')`, `unhideIndex('name')`, `dropIndex('name')` |
| New unique rule on old data | `collMod` with `index: { name, prepareUnique: true }`, repair, then `unique: true` |
| Size of each index | `db.c.stats().indexSizes` |

## Plans and performance

| Task | Command |
| --- | --- |
| Count the work | `find(…).explain('executionStats')` |
| See the plan cache | `db.c.aggregate([{ $planCacheStats: {} }])` |
| Empty it | `db.c.getPlanCache().clear()` |
| Allow one index for a shape | `setQuerySettings` with `settings: { indexHints: { ns, allowedIndexes: ['name'] } }` |
| Forbid a shape | `setQuerySettings` with `settings: { reject: true }` |
| Profile large scans | `db.setProfilingLevel(1, { filter: { docsExamined: { $gt: 1000 } } })` |
| Name a query | `find(…).comment('product-page')` |
| Running for more than 5 seconds | `db.currentOp({ active: true, secs_running: { $gt: 5 } })` |
| Stop one | `db.killOp(opid)` |

## Aggregation

| Task | Stage |
| --- | --- |
| Count for each value | `{ $sortByCount: '$city' }` |
| Best three of each group | `{ $group: { _id: '$city', best: { $topN: { n: 3, sortBy: { total: -1 }, output: '$_id' } } } }` |
| Join and keep all | `$lookup`, then `{ $unwind: { path: '$who', preserveNullAndEmptyArrays: true } }` |
| Running total | `$setWindowFields` with `window: { documents: ['unbounded', 'current'] }` |
| Fill missing days | `$densify`, then `$fill` |
| Update a stored report | `{ $merge: { into: 'sales', whenMatched: 'replace', whenNotMatched: 'insert' } }` |
| Replace a whole collection | `{ $out: 'sales' }` |
| Test without a collection | `db.aggregate([{ $documents: [{ a: 1 }] }, …])` |

## Transactions and guarantees

| Task | Command or rule |
| --- | --- |
| Transaction | `session.withTransaction(async () => { … })`, and `{ session }` in every operation |
| Several reads from one moment | `client.withSession({ snapshot: true }, …)` |
| Read your own write from a secondary | `causalConsistency: true`, `majority` for the write and the read |
| Safe write | `{ writeConcern: { w: 'majority' } }`, the default since 5.0 |
| Defaults of the cluster | `db.adminCommand({ getDefaultRWConcern: 1 })` |
| `WriteConflict` (112) | Repeat the whole transaction; look for a document that all of them write |
| Limits | 60 s, 5 ms for a lock, 10,000 open transactions on one server |

## Replication

| Task | Command |
| --- | --- |
| State of the set | `rs.status()`, `db.hello()` |
| Oplog window | `rs.printReplicationInfo()` |
| Delay of the members | `rs.printSecondaryReplicationInfo()` |
| Planned change of the primary | `rs.stepDown()` |
| Larger log | `db.adminCommand({ replSetResizeOplog: 1, size: 51200, minRetentionHours: 72 })` |
| Change the members | `cfg = rs.conf()`, change it, `rs.reconfig(cfg)`; one vote at a time |
| Read a report from a secondary | `readPreference=secondary&readPreferenceTags=use:reports` |
| Numbers | Heartbeat 2 s, timeout 10 s, 7 votes, 50 members, oplog 990 MB to 50 GB by default |

## Sharding

| Task | Command |
| --- | --- |
| Shard a new collection | `sh.shardAndDistributeCollection('shop.orders', { customer: 1, _id: 1 })` |
| Judge a key | `db.orders.analyzeShardKey({ customer: 1, _id: 1 })` |
| Which shards does a query ask? | `db.orders.find(…).explain().queryPlanner.winningPlan.shards` |
| Distribution and orphans | `db.getSiblingDB('admin').aggregate([{ $shardedDataDistribution: {} }])` |
| Add a field to the key | `db.adminCommand({ refineCollectionShardKey: 'shop.orders', key: { … } })` |
| New key | `sh.reshardCollection('shop.orders', { … })` |
| Same key, new shards | the same with `{ forceRedistribution: true }` |
| Move a small collection | `sh.moveCollection('shop.countries', 'shard2')` |
| Balancer | `sh.getBalancerState()`, `sh.balancerCollectionStatus('shop.orders')` |

## Change streams and time series

| Task | Command |
| --- | --- |
| Follow a collection | `db.orders.watch([{ $match: … }])` |
| Continue | `watch([], { resumeAfter: token })`; after a drop `startAfter` |
| Document as of now | `{ fullDocument: 'updateLookup' }` |
| Document before the change | `collMod` with `changeStreamPreAndPostImages: { enabled: true }`, then `fullDocumentBeforeChange` |
| Order of work | Write the change, then store the token |
| New time series | `createCollection('r', { timeseries: { timeField: 'at', metaField: 'sensor', granularity: 'minutes' } })` |
| Are the buckets full? | `db.r.stats().timeseries`: `bucketCount`, `numMeasurementsCommitted` |
| Delete old data | `collMod` with `expireAfterSeconds` |

## Search and vector search

| Task | Command |
| --- | --- |
| Create a search index | `createSearchIndex('words', { mappings: { dynamic: false, fields: … } })` |
| Create a vector index | `createSearchIndex('meaning', 'vectorSearch', { fields: [{ type: 'vector', path, numDimensions, similarity: 'cosine' }] })` |
| Is it ready? | `$listSearchIndexes`: `queryable: true` |
| Condition without a change of the score | `compound.filter` |
| Wrong letters | `text` with `fuzzy: { maxEdits: 1, prefixLength: 2 }` |
| Counts for each value | `$searchMeta` with `facet` |
| Next page | `searchAfter` with the `searchSequenceToken` of the last result |
| Nearest vectors | `$vectorSearch` with `numCandidates` (about 20 × `limit`) or `exact: true` |
| Words and meaning | `$rankFusion` (8.0), `$scoreFusion` (8.3) |

## Security

| Task | Command |
| --- | --- |
| Access control on | `security.authorization: enabled` |
| TLS required | `net.tls.mode: requireTLS`, `certificateKeyFile`, `CAFile` |
| Own role | `db.createRole({ role, privileges: [{ resource: { db, collection }, actions }], roles })` |
| User | `db.createUser({ user, pwd: passwordPrompt(), roles })` |
| Who am I, and what may I do? | `db.runCommand({ connectionStatus: 1, showPrivileges: true })` |
| New certificates without a restart | `db.adminCommand({ rotateCertificates: 1 })` |
| Value from the outside | `{ field: { $eq: value } }` |
| Data key | `clientEncryption.createDataKey('aws', { masterKey })` |
| New master key | `clientEncryption.rewrapManyDataKey(filter, { provider, masterKey })` |

## Operations

| Task | Command |
| --- | --- |
| Full dump of a set | `mongodump --uri … --oplog --out base` |
| Restore with these changes | `mongorestore --drop --oplogReplay base` |
| Stop before a mistake | `mongorestore --oplogReplay --oplogLimit <seconds>:<number> replay` |
| Lock for a snapshot on two volumes | `db.fsyncLock()`, then `db.fsyncUnlock()` |
| Health of the server | `db.serverStatus()`: `queues`, `wiredTiger.cache`, `connections` |
| Delay of the copies | `rs.printSecondaryReplicationInfo()` |
| Length of the oplog | `rs.printReplicationInfo()` |
| Data format | `db.adminCommand({ getParameter: 1, featureCompatibilityVersion: 1 })` |
| Change the data format | `db.adminCommand({ setFeatureCompatibilityVersion: '9.0', confirm: true })` |
| Fixed behaviour for the program | `serverApi: { version: '1', strict: true }` |
