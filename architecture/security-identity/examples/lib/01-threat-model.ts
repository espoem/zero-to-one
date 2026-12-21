/**
 * Module 01: Threat Modeling, Security Principles & ASVS 5.0
 * STRIDE element capability matrix and trust-boundary enforcement engine.
 */

export type STRIDEThreat =
  | 'Spoofing'
  | 'Tampering'
  | 'Repudiation'
  | 'InformationDisclosure'
  | 'DenialOfService'
  | 'ElevationOfPrivilege';

export interface DFDElement {
  id: string;
  type: 'ExternalEntity' | 'Process' | 'DataStore' | 'DataFlow';
  trustZone: 'UntrustedPublic' | 'DMZ' | 'InternalSecure';
}

export interface DataPacket {
  sourceId: string;
  destinationId: string;
  payload: Record<string, unknown>;
  authenticatedPrincipal?: { id: string; role: string; tokenValid: boolean };
}

// STRIDE element-to-threat capability matrix
export const ELEMENT_STRIDE_CAPABILITY: Record<DFDElement['type'], STRIDEThreat[]> = {
  ExternalEntity: ['Spoofing', 'Repudiation'],
  Process: [
    'Spoofing',
    'Tampering',
    'Repudiation',
    'InformationDisclosure',
    'DenialOfService',
    'ElevationOfPrivilege',
  ],
  DataStore: ['Tampering', 'Repudiation', 'InformationDisclosure', 'DenialOfService'],
  DataFlow: ['Tampering', 'InformationDisclosure', 'DenialOfService'],
};

// Trust boundary enforcement engine
export class TrustBoundaryGateway {
  private elements: Map<string, DFDElement>;

  constructor(elements: Map<string, DFDElement>) {
    this.elements = elements;
  }

  processFlow(packet: DataPacket): { allowed: boolean; reason?: string } {
    const src = this.elements.get(packet.sourceId);
    const dst = this.elements.get(packet.destinationId);

    if (!src || !dst) {
      return { allowed: false, reason: 'Unknown source or destination element' };
    }

    // Trust boundary crossing: Untrusted -> Secure requires valid authenticated principal
    const isBoundaryCrossing = src.trustZone !== dst.trustZone;
    if (isBoundaryCrossing && dst.trustZone === 'InternalSecure') {
      if (!packet.authenticatedPrincipal || !packet.authenticatedPrincipal.tokenValid) {
        return {
          allowed: false,
          reason: 'Fail-closed: unauthenticated crossing of trust boundary',
        };
      }
      if (packet.authenticatedPrincipal.role === 'unprivileged' && dst.type === 'DataStore') {
        return {
          allowed: false,
          reason: 'Least privilege violation: direct access to DataStore forbidden',
        };
      }
    }

    return { allowed: true };
  }
}
