// Faithful copy of DynamoSingleTableStore from technologies/aws/examples/lib/08-dynamodb-single-table.ts
// with one seeded bug: putItem appends duplicates instead of replacing the same PK/SK.
export interface DynamoItem {
  PK: string;
  SK: string;
  GSI1PK?: string;
  GSI1SK?: string;
  entityType: string;
  [key: string]: unknown;
}

export interface DynamoQueryInput {
  tableName: string;
  indexName?: string;
  partitionKey: { attribute: string; value: string };
  sortKeyCondition?: {
    attribute: string;
    operator: '=' | 'begins_with' | 'between' | '<' | '<=' | '>' | '>=';
    value: string;
    secondValue?: string;
  };
}

export interface QueryValidationResult {
  valid: boolean;
  errors: string[];
  matchedItems: DynamoItem[];
  consumedRcuEstimate: number;
}

export class DynamoSingleTableStore {
  private items: DynamoItem[] = [];

  public putItem(item: DynamoItem): void {
    // Seeded bug: overwrite detection removed, so duplicates accumulate.
    this.items.push(item);
  }

  public getItem(pk: string, sk: string): DynamoItem | undefined {
    return this.items.find((i) => i.PK === pk && i.SK === sk);
  }

  public query(input: DynamoQueryInput): QueryValidationResult {
    const errors: string[] = [];

    // DynamoDB Query Rules
    if (!input.partitionKey.value) {
      errors.push('Partition key value must be non-empty.');
    }

    if (input.sortKeyCondition?.operator === 'between' && !input.sortKeyCondition.secondValue) {
      errors.push("'between' sort key condition requires secondValue.");
    }

    if (errors.length > 0) {
      return { valid: false, errors, matchedItems: [], consumedRcuEstimate: 0 };
    }

    const isGsi = Boolean(input.indexName);
    const pkAttr = isGsi
      ? input.indexName === 'GSI1'
        ? 'GSI1PK'
        : input.partitionKey.attribute
      : 'PK';
    const skAttr = isGsi
      ? input.indexName === 'GSI1'
        ? 'GSI1SK'
        : (input.sortKeyCondition?.attribute ?? 'SK')
      : 'SK';

    const matched = this.items.filter((item) => {
      const itemPk = (item as Record<string, unknown>)[pkAttr];
      if (itemPk !== input.partitionKey.value) return false;

      if (!input.sortKeyCondition) return true;

      const itemSk = String((item as Record<string, unknown>)[skAttr] ?? '');
      const { operator, value, secondValue } = input.sortKeyCondition;

      switch (operator) {
        case '=':
          return itemSk === value;
        case 'begins_with':
          return itemSk.startsWith(value);
        case '<':
          return itemSk < value;
        case '<=':
          return itemSk <= value;
        case '>':
          return itemSk > value;
        case '>=':
          return itemSk >= value;
        case 'between':
          return secondValue ? itemSk >= value && itemSk <= secondValue : false;
        default:
          return false;
      }
    });

    // In DynamoDB, each RCU reads up to 4 KB of data (strongly consistent) or 8 KB (eventually consistent)
    const totalBytes = matched.reduce((acc, curr) => acc + JSON.stringify(curr).length, 0);
    const consumedRcu = Math.max(1, Math.ceil(totalBytes / 4096));

    return {
      valid: true,
      errors: [],
      matchedItems: matched,
      consumedRcuEstimate: consumedRcu,
    };
  }
}
