export type PipelineStage = 'layout' | 'paint' | 'composite';

export interface PropertyPerformanceProfile {
  property: string;
  invalidationStage: PipelineStage;
  triggersForcedLayout: boolean;
  canRunOnCompositorThread: boolean;
}

export const PROPERTY_PROFILES: Record<string, PropertyPerformanceProfile> = {
  // Layout triggers
  width: {
    property: 'width',
    invalidationStage: 'layout',
    triggersForcedLayout: true,
    canRunOnCompositorThread: false,
  },
  height: {
    property: 'height',
    invalidationStage: 'layout',
    triggersForcedLayout: true,
    canRunOnCompositorThread: false,
  },
  margin: {
    property: 'margin',
    invalidationStage: 'layout',
    triggersForcedLayout: true,
    canRunOnCompositorThread: false,
  },
  padding: {
    property: 'padding',
    invalidationStage: 'layout',
    triggersForcedLayout: true,
    canRunOnCompositorThread: false,
  },
  top: {
    property: 'top',
    invalidationStage: 'layout',
    triggersForcedLayout: true,
    canRunOnCompositorThread: false,
  },
  left: {
    property: 'left',
    invalidationStage: 'layout',
    triggersForcedLayout: true,
    canRunOnCompositorThread: false,
  },

  // Paint triggers
  color: {
    property: 'color',
    invalidationStage: 'paint',
    triggersForcedLayout: false,
    canRunOnCompositorThread: false,
  },
  'background-color': {
    property: 'background-color',
    invalidationStage: 'paint',
    triggersForcedLayout: false,
    canRunOnCompositorThread: false,
  },
  'box-shadow': {
    property: 'box-shadow',
    invalidationStage: 'paint',
    triggersForcedLayout: false,
    canRunOnCompositorThread: false,
  },
  visibility: {
    property: 'visibility',
    invalidationStage: 'paint',
    triggersForcedLayout: false,
    canRunOnCompositorThread: false,
  },
  filter: {
    property: 'filter',
    invalidationStage: 'paint',
    triggersForcedLayout: false,
    canRunOnCompositorThread: false,
  },
  'backdrop-filter': {
    property: 'backdrop-filter',
    invalidationStage: 'paint',
    triggersForcedLayout: false,
    canRunOnCompositorThread: false,
  },

  // Composite-only triggers
  transform: {
    property: 'transform',
    invalidationStage: 'composite',
    triggersForcedLayout: false,
    canRunOnCompositorThread: true,
  },
  opacity: {
    property: 'opacity',
    invalidationStage: 'composite',
    triggersForcedLayout: false,
    canRunOnCompositorThread: true,
  },
};

export class PipelineAnalyzer {
  static getInvalidationStage(property: string): PipelineStage {
    const profile = PROPERTY_PROFILES[property];
    if (!profile) {
      throw new Error(`Unknown CSS property profile: ${property}`);
    }
    return profile.invalidationStage;
  }

  static isCompositeOnly(property: string): boolean {
    return PROPERTY_PROFILES[property]?.invalidationStage === 'composite';
  }

  static detectLayoutThrashing(operations: Array<'read' | 'write'>): number {
    let thrashingEvents = 0;
    let pendingWrite = false;

    for (const op of operations) {
      if (op === 'write') {
        pendingWrite = true;
      } else if (op === 'read' && pendingWrite) {
        thrashingEvents++;
        pendingWrite = false; // Layout forced and cache refreshed
      }
    }

    return thrashingEvents;
  }
}
