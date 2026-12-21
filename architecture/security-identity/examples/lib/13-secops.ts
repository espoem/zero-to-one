/**
 * Module 13: Security Operations, Detection & Incident Response (OWASP A09:2025)
 * Audit log redaction, impossible-travel velocity detector, CVSS/EPSS triage.
 */

// Automated log redaction interceptor (OWASP A09)
export function redactAuditLog(logObj: Record<string, any>): Record<string, any> {
  const SENSITIVE_KEYS = new Set([
    'password',
    'secret',
    'token',
    'accesstoken',
    'refreshtoken',
    'authorization',
    'apikey',
    'creditcard',
    'ssn',
  ]);

  function redactRecursive(val: any): any {
    if (val === null || typeof val !== 'object') {
      return val;
    }
    if (Array.isArray(val)) {
      return val.map(redactRecursive);
    }
    const sanitized: Record<string, any> = {};
    for (const [k, v] of Object.entries(val)) {
      const lowerKey = k.toLowerCase().replace(/[-_]/g, '');
      if (SENSITIVE_KEYS.has(lowerKey)) {
        sanitized[k] = '[REDACTED]';
      } else {
        sanitized[k] = redactRecursive(v);
      }
    }
    return sanitized;
  }

  return redactRecursive(logObj);
}

// Great-circle distance between two coordinates (Haversine formula in km)
export function calculateDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6371; // Earth radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

// Impossible Travel Detector
export function checkImpossibleTravel(
  login1: { lat: number; lon: number; timestampMs: number },
  login2: { lat: number; lon: number; timestampMs: number },
): { isAnomaly: boolean; velocityKmH: number } {
  const distanceKm = calculateDistanceKm(login1.lat, login1.lon, login2.lat, login2.lon);
  const timeHours = Math.abs(login2.timestampMs - login1.timestampMs) / (1000 * 60 * 60);

  if (timeHours === 0) {
    return { isAnomaly: distanceKm > 10, velocityKmH: Infinity };
  }

  const velocityKmH = distanceKm / timeHours;
  // Threshold: > 900 km/h (faster than commercial passenger aircraft)
  return {
    isAnomaly: velocityKmH > 900,
    velocityKmH: Math.round(velocityKmH),
  };
}

// Vulnerability Triage (CVSS + EPSS)
export function triageVulnerability(cvss: number, epss: number): 'Act' | 'Attend' | 'Track' {
  // High EPSS (> 10% probability of active in-the-wild exploitation)
  if (epss >= 0.1 && cvss >= 7.0) {
    return 'Act'; // Critical emergency out-of-band hotfix
  }
  if (cvss >= 8.0 || epss >= 0.05) {
    return 'Attend'; // Next sprint release
  }
  return 'Track'; // Standard patch schedule
}
