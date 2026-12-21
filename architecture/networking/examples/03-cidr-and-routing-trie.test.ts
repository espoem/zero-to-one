import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { parseCidr, RoutingTrie } from './lib/03-cidr-routing.ts';

describe('Module 03: CIDR Math & Longest Prefix Match Routing Trie', () => {
  it('correctly calculates subnet parameters for 192.168.10.130/26', () => {
    const info = parseCidr('192.168.10.130/26');
    assert.equal(info.network, '192.168.10.128');
    assert.equal(info.mask, '255.255.255.192');
    assert.equal(info.broadcast, '192.168.10.191');
    assert.equal(info.usableHosts, 62);
    assert.equal(info.firstHost, '192.168.10.129');
    assert.equal(info.lastHost, '192.168.10.190');
  });

  it('proves Longest Prefix Match selects the most specific route', () => {
    const trie = new RoutingTrie();
    trie.addRoute('0.0.0.0/0', 'DefaultGateway');
    trie.addRoute('10.0.0.0/8', 'CorporateBackbone');
    trie.addRoute('10.20.0.0/16', 'BranchRouter');
    trie.addRoute('10.20.30.0/24', 'ServerVLAN');

    // Matches DefaultGateway
    assert.equal(trie.lookup('8.8.8.8')?.gateway, 'DefaultGateway');
    // Matches CorporateBackbone (10.0.0.0/8)
    assert.equal(trie.lookup('10.5.1.1')?.gateway, 'CorporateBackbone');
    // Matches BranchRouter (10.20.0.0/16)
    assert.equal(trie.lookup('10.20.1.100')?.gateway, 'BranchRouter');
    // Matches ServerVLAN (10.20.30.0/24) - Most Specific
    const match = trie.lookup('10.20.30.45');
    assert.equal(match?.gateway, 'ServerVLAN');
    assert.equal(match?.prefixLength, 24);
  });

  it('property test: any IP within /24 always selects /24 over /16 and /8', () => {
    const trie = new RoutingTrie();
    trie.addRoute('0.0.0.0/0', 'GW_Default');
    trie.addRoute('172.16.0.0/12', 'GW_Private');
    trie.addRoute('172.20.0.0/16', 'GW_DC');
    trie.addRoute('172.20.5.0/24', 'GW_Cluster');

    fc.assert(
      fc.property(fc.integer({ min: 1, max: 254 }), (host) => {
        const testIp = `172.20.5.${host}`;
        const match = trie.lookup(testIp);
        assert.equal(match?.gateway, 'GW_Cluster');
        assert.equal(match?.prefixLength, 24);
      }),
    );
  });
});
