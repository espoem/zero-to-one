import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BinarySchemaSerializer,
  type FieldDefinition,
  type Schema,
} from './lib/10-schema-evolution.ts';

export { BinarySchemaSerializer, type FieldDefinition, type Schema };

describe('Binary Schema Evolution & Wire Compatibility', () => {
  const schemaV1: Schema = {
    version: 1,
    fields: [
      { tag: 1, name: 'userId', type: 'int', required: true },
      { tag: 2, name: 'username', type: 'string', required: true },
    ],
  };

  it('demonstrates Backward Compatibility: new reader schema reads old serialized data', () => {
    // V2 adds an optional field 'email' with default value
    const schemaV2: Schema = {
      version: 2,
      fields: [
        { tag: 1, name: 'userId', type: 'int', required: true },
        { tag: 2, name: 'username', type: 'string', required: true },
        {
          tag: 3,
          name: 'email',
          type: 'string',
          required: false,
          defaultValue: 'unknown@example.com',
        },
      ],
    };

    // Producer encodes with V1
    const v1Bytes = BinarySchemaSerializer.encodeRecord(
      { userId: 101, username: 'alice' },
      schemaV1,
    );

    // Consumer decodes with V2 (New code reading old data)
    const decodedV2 = BinarySchemaSerializer.decodeRecord(v1Bytes, schemaV2);

    assert.equal(decodedV2.userId, 101);
    assert.equal(decodedV2.username, 'alice');
    // Field absent in old data populated with default!
    assert.equal(decodedV2.email, 'unknown@example.com');
  });

  it('demonstrates Forward Compatibility: old reader schema reads new serialized data', () => {
    const schemaV2: Schema = {
      version: 2,
      fields: [
        { tag: 1, name: 'userId', type: 'int', required: true },
        { tag: 2, name: 'username', type: 'string', required: true },
        { tag: 3, name: 'bio', type: 'string', required: false },
      ],
    };

    // Producer encodes with V2 (including new field bio)
    const v2Bytes = BinarySchemaSerializer.encodeRecord(
      { userId: 202, username: 'bob', bio: 'Distributed systems architect' },
      schemaV2,
    );

    // Consumer decodes with V1 (Old code reading new data)
    const decodedV1 = BinarySchemaSerializer.decodeRecord(v2Bytes, schemaV1);

    assert.equal(decodedV1.userId, 202);
    assert.equal(decodedV1.username, 'bob');
    // Unrecognized tag 3 safely ignored without throwing!
    assert.equal(decodedV1.bio, undefined);
  });

  it('negative test: adding a required field with no default breaks backward compatibility', () => {
    const breakingSchemaV2: Schema = {
      version: 2,
      fields: [
        { tag: 1, name: 'userId', type: 'int', required: true },
        { tag: 2, name: 'username', type: 'string', required: true },
        // REQUIRED FIELD WITHOUT DEFAULT: BREAKS OLD DATA!
        { tag: 4, name: 'securityToken', type: 'string', required: true },
      ],
    };

    const v1Bytes = BinarySchemaSerializer.encodeRecord(
      { userId: 303, username: 'charlie' },
      schemaV1,
    );

    assert.throws(
      () => BinarySchemaSerializer.decodeRecord(v1Bytes, breakingSchemaV2),
      /Deserialization failed: missing required field securityToken/,
    );
  });
});
