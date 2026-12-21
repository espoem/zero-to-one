/**
 * Module 12: Software Supply Chain & Dependency Security (OWASP A03:2025)
 * Lockfile integrity verification, dependency-confusion scan, lifecycle-script audit.
 */
import crypto from 'node:crypto';

// Verify package tarball bytes against npm integrity string (sha512-...)
export function verifyPackageIntegrity(tarballBytes: Buffer, integrityHeader: string): boolean {
  if (!integrityHeader.startsWith('sha512-')) {
    return false; // Require modern SHA-512 integrity
  }
  const expectedBase64 = integrityHeader.slice(7);
  const actualHash = crypto.createHash('sha512').update(tarballBytes).digest('base64');
  return crypto.timingSafeEqual(Buffer.from(actualHash), Buffer.from(expectedBase64));
}

// Scans dependencies for Dependency Confusion risks
export function scanDependencyConfusion(
  dependencies: string[],
  internalScopes: string[],
  publicRegistryPackages: Set<string>,
): { riskyPackages: string[] } {
  const risky: string[] = [];

  for (const dep of dependencies) {
    // If a package is unscoped (e.g. "auth-core") and exists on the public registry,
    // an attacker can shadow internal code by publishing version 99.9.9!
    const isScoped = internalScopes.some((scope) => dep.startsWith(`@${scope}/`));
    if (!isScoped && publicRegistryPackages.has(dep)) {
      risky.push(dep);
    }
  }

  return { riskyPackages: risky };
}

// Lifecycle script auditor (OWASP A03)
export function auditLifecycleScripts(packageManifest: Record<string, any>): {
  hasDangerousScripts: boolean;
  scripts: string[];
} {
  const dangerousHooks = ['preinstall', 'install', 'postinstall', 'prepublish', 'prepare'];
  const found: string[] = [];

  const scripts = packageManifest.scripts || {};
  for (const hook of dangerousHooks) {
    if (scripts[hook]) {
      found.push(hook);
    }
  }

  return {
    hasDangerousScripts: found.length > 0,
    scripts: found,
  };
}
