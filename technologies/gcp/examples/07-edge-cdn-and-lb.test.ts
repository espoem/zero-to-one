import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCdnCacheKey,
  evaluateCdnCacheability,
  selectLoadBalancer,
} from './lib/04-edge-models.ts';

describe('Cloud CDN Cache Decision, Cache Key, and Load Balancer Selection Models', () => {
  it('FORCE_CACHE_ALL caches HTTP 200 responses despite origin private headers', () => {
    const decision = evaluateCdnCacheability('FORCE_CACHE_ALL', {
      statusCode: 200,
      cacheControl: 'private, no-store, max-age=0',
      contentType: 'application/json',
    });

    assert.equal(decision.cacheable, true);
    assert.match(decision.reason, /FORCE_CACHE_ALL/);
  });

  it('USE_ORIGIN_HEADERS requires public cacheable directives with positive max-age', () => {
    const privateResponse = evaluateCdnCacheability('USE_ORIGIN_HEADERS', {
      statusCode: 200,
      cacheControl: 'private, max-age=3600',
      contentType: 'application/json',
    });
    assert.equal(privateResponse.cacheable, false);

    const zeroAgeResponse = evaluateCdnCacheability('USE_ORIGIN_HEADERS', {
      statusCode: 200,
      cacheControl: 'public, max-age=0',
      contentType: 'text/css',
    });
    assert.equal(zeroAgeResponse.cacheable, false);

    const cacheableResponse = evaluateCdnCacheability('USE_ORIGIN_HEADERS', {
      statusCode: 200,
      cacheControl: 'public, max-age=86400',
      contentType: 'text/css',
    });
    assert.equal(cacheableResponse.cacheable, true);
  });

  it('CACHE_ALL_STATIC caches static assets and skips dynamic JSON responses', () => {
    const staticAsset = evaluateCdnCacheability('CACHE_ALL_STATIC', {
      statusCode: 200,
      contentType: 'text/javascript; charset=utf-8',
    });
    assert.equal(staticAsset.cacheable, true);

    const dynamicJson = evaluateCdnCacheability('CACHE_ALL_STATIC', {
      statusCode: 200,
      contentType: 'application/json',
    });
    assert.equal(dynamicJson.cacheable, false);
  });

  it('Cache key whitelist removes tracking parameters and sorts retained query parameters', () => {
    const key = computeCdnCacheKey(
      {
        host: 'cdn.example.com',
        path: '/media/segment.ts',
        query: [
          ['utm_source', 'newsletter'],
          ['sort', 'asc'],
          ['category', 'sports'],
        ],
      },
      ['category', 'sort'],
    );

    assert.equal(key, 'cdn.example.com/media/segment.ts?category=sports&sort=asc|');
  });

  it('Load balancer selection routes regional L7 traffic and L4 UDP traffic correctly', () => {
    assert.equal(
      selectLoadBalancer({
        layer: 'L7',
        exposure: 'EXTERNAL',
        scope: 'REGIONAL',
      }),
      'REGIONAL_EXTERNAL_APPLICATION',
    );
    assert.equal(
      selectLoadBalancer({
        layer: 'L4',
        exposure: 'EXTERNAL',
        proxyMode: 'PASSTHROUGH',
      }),
      'EXTERNAL_PASSTHROUGH_NETWORK',
    );
    assert.equal(
      selectLoadBalancer({
        layer: 'L7',
        exposure: 'INTERNAL',
      }),
      'INTERNAL_APPLICATION',
    );
  });
});
