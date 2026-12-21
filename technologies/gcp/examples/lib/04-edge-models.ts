/**
 * Deterministic Cloud CDN cache-decision, cache-key, and load-balancer selection models
 * for Module 04.
 */

export type CdnCacheMode = 'CACHE_ALL_STATIC' | 'USE_ORIGIN_HEADERS' | 'FORCE_CACHE_ALL';

export interface CdnOriginResponse {
  statusCode: number;
  cacheControl?: string;
  contentType?: string;
}

export interface CdnCacheDecision {
  cacheable: boolean;
  reason: string;
}

const STATIC_CONTENT_TYPES = [
  'text/css',
  'javascript',
  'image/',
  'font/',
  'video/',
  'audio/',
  'application/pdf',
];

export function evaluateCdnCacheability(
  mode: CdnCacheMode,
  response: CdnOriginResponse,
): CdnCacheDecision {
  if (response.statusCode !== 200) {
    return { cacheable: false, reason: 'only HTTP 200 responses are cacheable' };
  }

  const directives = (response.cacheControl ?? '').toLowerCase();
  const forbiddenByOrigin = /\b(private|no-store|no-cache)\b/.test(directives);

  if (mode === 'FORCE_CACHE_ALL') {
    return {
      cacheable: true,
      reason: 'FORCE_CACHE_ALL caches every HTTP 200 response and ignores origin directives',
    };
  }

  if (mode === 'USE_ORIGIN_HEADERS') {
    const hasPublic = /\bpublic\b/.test(directives);
    const maxAgeMatch = /max-age\s*=\s*(\d+)/.exec(directives);
    const positiveMaxAge = maxAgeMatch ? Number(maxAgeMatch[1]) > 0 : false;
    if (!hasPublic || !positiveMaxAge || forbiddenByOrigin) {
      return {
        cacheable: false,
        reason: 'origin headers do not declare public positive max-age',
      };
    }
    return { cacheable: true, reason: 'origin headers declare public positive max-age' };
  }

  // CACHE_ALL_STATIC respects origin no-cache directives and caches static content types only.
  if (forbiddenByOrigin) {
    return { cacheable: false, reason: 'origin Cache-Control forbids caching' };
  }
  const contentType = (response.contentType ?? '').toLowerCase();
  const isStatic = STATIC_CONTENT_TYPES.some((prefix) => contentType.includes(prefix));
  if (!isStatic) {
    return { cacheable: false, reason: 'dynamic content is not cached under CACHE_ALL_STATIC' };
  }
  return { cacheable: true, reason: 'static asset cached under CACHE_ALL_STATIC' };
}

export interface CdnCacheKeyRequest {
  host: string;
  path: string;
  query: Array<[string, string]>;
  headers?: Record<string, string>;
}

export function computeCdnCacheKey(
  request: CdnCacheKeyRequest,
  queryWhitelist: string[],
  includedHeaders: string[] = [],
): string {
  const retainedQuery = request.query
    .filter(([key]) => queryWhitelist.includes(key))
    .sort(([a], [b]) => a.localeCompare(b));
  const queryString = retainedQuery.map(([key, value]) => `${key}=${value}`).join('&');
  const headerString = [...includedHeaders]
    .map((header) => header.toLowerCase())
    .sort()
    .map((header) => `${header}=${request.headers?.[header] ?? ''}`)
    .join(';');
  return `${request.host}${request.path}?${queryString}|${headerString}`;
}

export type LoadBalancerType =
  | 'GLOBAL_EXTERNAL_APPLICATION'
  | 'REGIONAL_EXTERNAL_APPLICATION'
  | 'INTERNAL_APPLICATION'
  | 'EXTERNAL_PASSTHROUGH_NETWORK'
  | 'INTERNAL_PASSTHROUGH_NETWORK'
  | 'EXTERNAL_PROXY_NETWORK';

export interface LoadBalancerRequest {
  layer: 'L7' | 'L4';
  exposure: 'EXTERNAL' | 'INTERNAL';
  scope?: 'GLOBAL' | 'REGIONAL';
  proxyMode?: 'PASSTHROUGH' | 'PROXY';
}

export function selectLoadBalancer(request: LoadBalancerRequest): LoadBalancerType {
  if (request.layer === 'L7') {
    if (request.exposure === 'INTERNAL') return 'INTERNAL_APPLICATION';
    return request.scope === 'REGIONAL'
      ? 'REGIONAL_EXTERNAL_APPLICATION'
      : 'GLOBAL_EXTERNAL_APPLICATION';
  }
  if (request.proxyMode === 'PROXY') return 'EXTERNAL_PROXY_NETWORK';
  return request.exposure === 'INTERNAL'
    ? 'INTERNAL_PASSTHROUGH_NETWORK'
    : 'EXTERNAL_PASSTHROUGH_NETWORK';
}
