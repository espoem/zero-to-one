import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  eventDedupKey,
  containsLoop,
  encryptionOptionFor,
  type S3Event,
  type S3EventName,
} from './lib/11-s3-operational-surface.ts';

describe('S3 operational surface invariants', () => {
  it('deduplicates at-least-once notifications by bucket, key, versionId, and eventName', () => {
    const event: S3Event = {
      bucket: 'incoming',
      key: 'uploads/a.json',
      versionId: 'v1',
      eventName: 'ObjectCreated:CompleteMultipartUpload',
    };
    const seen = new Set<string>();
    let delivered = 0;
    for (const _ of [1, 2, 3]) {
      const key = eventDedupKey(event);
      if (seen.has(key)) continue;
      seen.add(key);
      delivered += 1;
    }
    assert.equal(delivered, 1);
    // A new version or a different event type is a distinct event.
    assert.notEqual(eventDedupKey(event), eventDedupKey({ ...event, versionId: 'v2' }));
    assert.notEqual(
      eventDedupKey(event),
      eventDedupKey({ ...event, eventName: 'ObjectRemoved:Delete' }),
    );
  });

  it('event identity keys are stable and distinguish each field deterministically', () => {
    const events: S3Event[] = [];
    for (const bucket of ['a', 'b']) {
      for (const key of ['k1', 'k2']) {
        for (const versionId of ['v1', 'v2']) {
          for (const eventName of [
            'ObjectCreated:Put',
            'ObjectRemoved:Delete',
            'ObjectRestore:Post',
          ] as S3EventName[]) {
            events.push({ bucket, key, versionId, eventName });
          }
        }
      }
    }
    const keys = events.map((event) => eventDedupKey(event));
    assert.equal(new Set(keys).size, events.length);
    for (const event of events) {
      assert.equal(eventDedupKey(event), eventDedupKey({ ...event }));
      assert.equal(eventDedupKey(event).split('\u0000').length, 4);
    }
  });

  it('flags same-bucket notification loops except when prefixes are disjoint', () => {
    assert.equal(containsLoop('b', '', 'b', 'out/'), true);
    assert.equal(containsLoop('b', 'in/', 'b', 'in/'), true);
    assert.equal(containsLoop('b', 'in/', 'b', 'in/sub/'), true);
    assert.equal(containsLoop('b', 'in/', 'b', 'out/'), false);
    assert.equal(containsLoop('b', 'in/', 'other', 'in/'), false);
  });

  it('chooses the least complex encryption option that meets the requirement', () => {
    assert.equal(
      encryptionOptionFor({
        dualLayerCompliance: false,
        needsCustomerManagedKeyAudit: false,
        legacyCustomerProvidedKey: false,
      }),
      'SSE-S3',
    );
    assert.equal(
      encryptionOptionFor({
        dualLayerCompliance: false,
        needsCustomerManagedKeyAudit: true,
        legacyCustomerProvidedKey: false,
      }),
      'SSE-KMS',
    );
    assert.equal(
      encryptionOptionFor({
        dualLayerCompliance: true,
        needsCustomerManagedKeyAudit: true,
        legacyCustomerProvidedKey: false,
      }),
      'DSSE-KMS',
    );
    assert.equal(
      encryptionOptionFor({
        dualLayerCompliance: true,
        needsCustomerManagedKeyAudit: true,
        legacyCustomerProvidedKey: true,
      }),
      'SSE-C',
    );
  });
});
