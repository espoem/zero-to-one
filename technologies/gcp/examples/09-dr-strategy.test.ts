import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { selectDrTier } from './lib/09-dr-models.ts';

describe('Disaster Recovery Tier Classification Engine', () => {
  it('DR classifier selects Multi-Region Active-Active only for near-zero RTO and zero RPO', () => {
    assert.equal(selectDrTier({ rtoMinutes: 0.5, rpoMinutes: 0 }), 'MULTI_REGION_ACTIVE_ACTIVE');
    assert.equal(selectDrTier({ rtoMinutes: 2, rpoMinutes: 0 }), 'WARM_STANDBY');
  });

  it('DR classifier selects Pilot Light for sub-15-minute RPO and 30-minute RTO', () => {
    assert.equal(selectDrTier({ rtoMinutes: 30, rpoMinutes: 14 }), 'PILOT_LIGHT');
    assert.equal(selectDrTier({ rtoMinutes: 30, rpoMinutes: 15 }), 'BACKUP_AND_RESTORE');
  });

  it('DR classifier selects Warm Standby for sub-10-minute RTO and sub-1-minute RPO', () => {
    assert.equal(selectDrTier({ rtoMinutes: 9, rpoMinutes: 0.5 }), 'WARM_STANDBY');
    assert.equal(selectDrTier({ rtoMinutes: 10, rpoMinutes: 0.5 }), 'PILOT_LIGHT');
  });

  it('DR classifier selects Backup and Restore when RTO and RPO exceed standby thresholds', () => {
    assert.equal(selectDrTier({ rtoMinutes: 120, rpoMinutes: 60 }), 'BACKUP_AND_RESTORE');
  });
});
