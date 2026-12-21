import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { selectBestBGPRoute, validateRPKI, type BGPRoute, type ROA } from './lib/04-bgp-rpki.ts';

describe('Module 04: BGP Path Selection & RPKI Route Origin Validation', () => {
  it('selects route with higher LOCAL_PREF despite longer AS_PATH (Economic Peering Rule)', () => {
    const transitRoute: BGPRoute = {
      prefix: '203.0.113.0/24',
      nextHop: '198.51.100.1',
      localPref: 100, // Paid transit
      asPath: [64501, 64500], // 2 hops
      origin: 'IGP',
      isEBGP: true,
      routerId: '198.51.100.1',
    };

    const peeringRoute: BGPRoute = {
      prefix: '203.0.113.0/24',
      nextHop: '198.51.100.2',
      localPref: 200, // Free peering at IXP
      asPath: [64502, 64503, 64500], // 3 hops (longer!)
      origin: 'IGP',
      isEBGP: true,
      routerId: '198.51.100.2',
    };

    const best = selectBestBGPRoute([transitRoute, peeringRoute]);
    assert.equal(best.nextHop, '198.51.100.2');
    assert.equal(best.localPref, 200);
  });

  it('selects shortest AS_PATH when LOCAL_PREF is equal', () => {
    const routeA: BGPRoute = {
      prefix: '192.0.2.0/24',
      nextHop: '10.0.0.1',
      localPref: 100,
      asPath: [64510, 64520, 64500], // 3 hops
      origin: 'IGP',
      isEBGP: true,
      routerId: '10.0.0.1',
    };

    const routeB: BGPRoute = {
      prefix: '192.0.2.0/24',
      nextHop: '10.0.0.2',
      localPref: 100,
      asPath: [64530, 64500], // 2 hops
      origin: 'IGP',
      isEBGP: true,
      routerId: '10.0.0.2',
    };

    const best = selectBestBGPRoute([routeA, routeB]);
    assert.equal(best.nextHop, '10.0.0.2');
  });

  it('detects and invalidates sub-prefix BGP hijack using RPKI ROV', () => {
    const roaDatabase: ROA[] = [
      {
        prefix: '198.51.100.0/22',
        prefixLength: 22,
        maxLength: 22, // No sub-prefixes permitted!
        asn: 64500, // Legitimate owner
      },
    ];

    // Legitimate announcement
    const validState = validateRPKI('198.51.100.0/22', 64500, roaDatabase);
    assert.equal(validState, 'VALID');

    // Hijack 1: Malicious ASN announcing same prefix
    const hijackAsn = validateRPKI('198.51.100.0/22', 64555, roaDatabase);
    assert.equal(hijackAsn, 'INVALID');

    // Hijack 2: Sub-prefix hijack (/24 exceeds maxLength /22)
    const subprefixHijack = validateRPKI('198.51.100.0/24', 64500, roaDatabase);
    assert.equal(subprefixHijack, 'INVALID');

    // Unknown prefix without ROA
    const unknownState = validateRPKI('203.0.113.0/24', 64500, roaDatabase);
    assert.equal(unknownState, 'NOT_FOUND');
  });
});
