/**
 * Disaster Recovery tier classifier from Module 09 RTO/RPO objective table.
 */

export type DrStrategy =
  | 'BACKUP_AND_RESTORE'
  | 'PILOT_LIGHT'
  | 'WARM_STANDBY'
  | 'MULTI_REGION_ACTIVE_ACTIVE';

export interface DrObjective {
  rtoMinutes: number;
  rpoMinutes: number;
}

export function selectDrTier(objective: DrObjective): DrStrategy {
  if (objective.rpoMinutes === 0 && objective.rtoMinutes <= 0.5) {
    return 'MULTI_REGION_ACTIVE_ACTIVE';
  }
  if (objective.rpoMinutes < 1 && objective.rtoMinutes < 10) {
    return 'WARM_STANDBY';
  }
  if (objective.rpoMinutes < 15 && objective.rtoMinutes <= 30) {
    return 'PILOT_LIGHT';
  }
  return 'BACKUP_AND_RESTORE';
}
