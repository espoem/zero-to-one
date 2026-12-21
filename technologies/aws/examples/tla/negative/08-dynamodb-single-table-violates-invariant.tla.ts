// Seeded-bug spec: mutant copy differs by one seeded bug; expected exit 12 (-violates-invariant).
// Bounds: 3 item templates (customer profile, 2 orders) under customer CUST#1, 2 content versions ('x', 'y'), at most 3 put transitions.
// Unmodeled: RCU byte accounting, transactional writes, GSI replication lag, and partition splitting across 10 GB item collections.
// Implementation: technologies/aws/examples/lib/08-dynamodb-single-table.ts (DynamoSingleTableStore).
import { DynamoSingleTableStore, type DynamoItem } from './mutants/08-dynamodb-bug.ts';

type ItemKind = 'profile' | 'orderA' | 'orderB';

const itemFor = (kind: ItemKind, version: 'x' | 'y'): DynamoItem => {
  if (kind === 'profile') {
    return { PK: 'CUST#1', SK: 'PROFILE', entityType: 'CUSTOMER', version };
  }
  if (kind === 'orderA') {
    return {
      PK: 'CUST#1',
      SK: 'ORD#2026-11-01',
      GSI1PK: 'STATUS#PENDING',
      GSI1SK: '2026-11-01',
      entityType: 'ORDER',
      version,
    };
  }
  return {
    PK: 'CUST#1',
    SK: 'ORD#2026-11-02',
    GSI1PK: 'STATUS#COMPLETED',
    GSI1SK: '2026-11-02',
    entityType: 'ORDER',
    version,
  };
};

let store = new DynamoSingleTableStore();
let steps: 0 | 1 | 2 | 3 = 0;

export const put = (kind: ItemKind, version: 'x' | 'y') => {
  if (steps >= 3) return;
  store.putItem(itemFor(kind, version));
  steps = (steps + 1) as 0 | 1 | 2 | 3;
};

// Invariant: [Module 08 §2](../../../modules/08-nosql-dynamodb-and-in-memory-caching.md#2-dynamodb-single-table-design)
// Overloaded PK/SK writes replace the same logical item instead of duplicating it, prefix queries stay inside the partition, GSI1 queries use GSI1PK, and between requires two bounds.
export const singleTableQueryIntegrity = (): boolean => {
  const allCustomer = store.query({
    tableName: 'EnterpriseTable',
    partitionKey: { attribute: 'PK', value: 'CUST#1' },
  });
  if (!allCustomer.valid) return false;
  if (allCustomer.matchedItems.some((item) => item.PK !== 'CUST#1')) return false;
  if (allCustomer.matchedItems.length > 3) return false;
  const sortKeys = allCustomer.matchedItems.map((item) => item.SK);
  if (new Set(sortKeys).size !== sortKeys.length) return false;

  const orders = store.query({
    tableName: 'EnterpriseTable',
    partitionKey: { attribute: 'PK', value: 'CUST#1' },
    sortKeyCondition: { attribute: 'SK', operator: 'begins_with', value: 'ORD#' },
  });
  if (!orders.valid) return false;
  if (orders.matchedItems.some((item) => !item.SK.startsWith('ORD#'))) return false;
  if (orders.matchedItems.length > 2) return false;

  const pending = store.query({
    tableName: 'EnterpriseTable',
    indexName: 'GSI1',
    partitionKey: { attribute: 'GSI1PK', value: 'STATUS#PENDING' },
  });
  if (!pending.valid) return false;
  if (pending.matchedItems.some((item) => item.GSI1PK !== 'STATUS#PENDING')) return false;

  const invalidBetween = store.query({
    tableName: 'EnterpriseTable',
    partitionKey: { attribute: 'PK', value: 'CUST#1' },
    sortKeyCondition: { attribute: 'SK', operator: 'between', value: 'ORD#2026-11-01' },
  });
  return !invalidBetween.valid;
};
