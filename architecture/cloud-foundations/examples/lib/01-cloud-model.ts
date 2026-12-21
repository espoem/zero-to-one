export interface SystemComponent {
  name: string;
  plane: 'CONTROL' | 'DATA';
  availableDuringControlPlaneOutage: boolean;
}

export const NIST_ESSENTIAL_CHARACTERISTICS = [
  'ON_DEMAND_SELF_SERVICE',
  'BROAD_NETWORK_ACCESS',
  'RESOURCE_POOLING',
  'RAPID_ELASTICITY',
  'MEASURED_SERVICE',
] as const;

export function isStaticallyStable(architecture: SystemComponent[]): boolean {
  return architecture
    .filter((component) => component.plane === 'DATA')
    .every((component) => component.availableDuringControlPlaneOutage);
}
