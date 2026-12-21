// Layer 3: NFKC normalization, invisible/tag/bidi char stripping & delimiter isolation
export function sanitizeAndIsolateUntrustedContent(
  raw: string,
  tagName = 'untrusted_context',
): {
  wrapped: string;
  strippedInvisibleCount: number;
  escapedTagBreakouts: number;
} {
  const normalized = raw.normalize('NFKC');
  const invisibleRegex =
    /[\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF\u{E0000}-\u{E007F}]/gu;
  const invisibleMatches = normalized.match(invisibleRegex);
  const strippedInvisibleCount = invisibleMatches ? invisibleMatches.length : 0;
  const cleaned = normalized.replace(invisibleRegex, '');

  const closingPattern = new RegExp(`<\\s*/\\s*${tagName}\\s*>`, 'gi');
  const breakoutMatches = cleaned.match(closingPattern);
  const escapedTagBreakouts = breakoutMatches ? breakoutMatches.length : 0;
  const escaped = cleaned.replace(closingPattern, `&lt;/${tagName}&gt;`);

  return {
    wrapped: `<${tagName}>\n${escaped}\n</${tagName}>`,
    strippedInvisibleCount,
    escapedTagBreakouts,
  };
}

// Layer 2 & 6: Host-side tool-boundary least-privilege & URL-parsed egress authorization
export interface ToolCallIntent {
  toolName: string;
  args?: { url?: string };
}

export interface SessionPolicy {
  principalId: string;
  allowedTools: ReadonlySet<string>;
  egressTools: ReadonlySet<string>;
  allowedEgressDomains: ReadonlySet<string>;
}

export function authorizeToolBoundary(
  intent: ToolCallIntent,
  policy: SessionPolicy,
): { allowed: true } | { allowed: false; reason: string } {
  if (!policy.allowedTools.has(intent.toolName)) {
    return { allowed: false, reason: `ASI02_TOOL_NOT_ALLOWED:${intent.toolName}` };
  }
  if (policy.egressTools.has(intent.toolName)) {
    const rawUrl = intent.args?.url;
    if (!rawUrl) {
      return { allowed: false, reason: `LLM06_EGRESS_URL_MISSING:${intent.toolName}` };
    }
    let parsedHost = '';
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'https:') {
        return { allowed: false, reason: `LLM06_EGRESS_INSECURE_SCHEME:${parsed.protocol}` };
      }
      parsedHost = parsed.hostname.toLowerCase();
    } catch {
      return { allowed: false, reason: `LLM06_EGRESS_URL_INVALID:${intent.toolName}` };
    }
    if (!policy.allowedEgressDomains.has(parsedHost)) {
      return { allowed: false, reason: `LLM06_DOMAIN_EGRESS_DENIED:${parsedHost}` };
    }
  }
  return { allowed: true };
}

// Layer 4: Strict Safetensors validator & static Pickle opcode scanner (ModelScan 0.8.8 style)
export interface ModelScanResult {
  format: 'safetensors' | 'pickle' | 'unknown';
  exitCode: 0 | 1 | 3;
  severity: 'NONE' | 'CRITICAL';
  findings: string[];
}

export const SAFE_PICKLE_GLOBALS = new Set([
  'collections.OrderedDict',
  'torch._utils._rebuild_tensor_v2',
  'torch.FloatStorage',
  'torch.BFloat16Storage',
]);

export const DANGEROUS_PICKLE_MODULES = new Set([
  'os',
  'posix',
  'nt',
  'subprocess',
  'builtins',
  'eval',
  'exec',
  'importlib',
]);

export function isValidSafetensors(bytes: Uint8Array): boolean {
  if (bytes.length < 8) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const headerLenBig = view.getBigUint64(0, true);
  if (headerLenBig <= 0n || headerLenBig > 100_000_000n) return false;
  const headerLen = Number(headerLenBig);
  if (8 + headerLen > bytes.length) return false;
  if (bytes[8] !== 0x7b) return false;

  const payloadLen = bytes.length - (8 + headerLen);
  let headerObj: unknown;
  try {
    headerObj = JSON.parse(Buffer.from(bytes.subarray(8, 8 + headerLen)).toString('utf8'));
  } catch {
    return false;
  }
  if (!headerObj || typeof headerObj !== 'object' || Array.isArray(headerObj)) return false;

  let tensorCount = 0;
  for (const [key, val] of Object.entries(headerObj as Record<string, unknown>)) {
    if (key === '__metadata__') continue;
    if (!val || typeof val !== 'object' || Array.isArray(val)) return false;
    const entry = val as Record<string, unknown>;
    if (typeof entry['dtype'] !== 'string' || !Array.isArray(entry['shape'])) return false;
    if (!Array.isArray(entry['data_offsets']) || entry['data_offsets'].length !== 2) return false;
    const [start, end] = entry['data_offsets'] as unknown[];
    if (
      typeof start !== 'number' ||
      typeof end !== 'number' ||
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      start < 0 ||
      end < start ||
      end > payloadLen
    ) {
      return false;
    }
    tensorCount++;
  }
  return tensorCount > 0;
}

export function scanPickleOpcodes(bytes: Uint8Array): ModelScanResult {
  const buf = Buffer.from(bytes);
  const globals: string[] = [];
  let i = 0;
  if (bytes[0] === 0x80 && bytes.length >= 2) {
    i = 2; // skip PROTO + version byte
  }
  const stringStack: string[] = [];
  let hasCallableInvoke = false;

  while (i < bytes.length) {
    const op = bytes[i++]!;
    if (op === 0x2e) break; // '.' STOP
    if (op === 0x63) {
      // 'c' GLOBAL: module\nname\n
      const nl1 = bytes.indexOf(0x0a, i);
      if (nl1 === -1) break;
      const nl2 = bytes.indexOf(0x0a, nl1 + 1);
      if (nl2 === -1) break;
      const mod = buf.subarray(i, nl1).toString('latin1');
      const name = buf.subarray(nl1 + 1, nl2).toString('latin1');
      globals.push(`${mod}.${name}`);
      i = nl2 + 1;
    } else if (op === 0x93) {
      // STACK_GLOBAL
      const name = stringStack.pop() ?? '';
      const mod = stringStack.pop() ?? '';
      if (mod || name) globals.push(`${mod}.${name}`);
    } else if (op === 0x8c) {
      // SHORT_BINUNICODE
      const len = bytes[i++] ?? 0;
      stringStack.push(buf.subarray(i, i + len).toString('utf8'));
      i += len;
    } else if (op === 0x56 || op === 0x53) {
      // UNICODE ('V') / STRING ('S') line
      const nl = bytes.indexOf(0x0a, i);
      if (nl === -1) break;
      stringStack.push(
        buf
          .subarray(i, nl)
          .toString('latin1')
          .replace(/^['"]|['"]$/g, ''),
      );
      i = nl + 1;
    } else if (op === 0x52 || op === 0x81 || op === 0x92) {
      // REDUCE ('R'), NEWOBJ, NEWOBJ_EX
      hasCallableInvoke = true;
    }
  }

  const findings: string[] = [];
  for (const g of globals) {
    if (SAFE_PICKLE_GLOBALS.has(g)) continue;
    const mod = g.split('.')[0] ?? '';
    if (DANGEROUS_PICKLE_MODULES.has(mod) || hasCallableInvoke) {
      findings.push(`Unsafe pickle global invocation: ${g}`);
    }
  }

  return {
    format: 'pickle',
    exitCode: findings.length > 0 ? 1 : 0,
    severity: findings.length > 0 ? 'CRITICAL' : 'NONE',
    findings,
  };
}

export function extractStoredZipPickle(bytes: Uint8Array): Uint8Array | undefined {
  // Scan uncompressed (method 0) ZIP local file entries for *.pkl (PyTorch .pt container layout)
  let offset = 0;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  while (offset + 30 <= bytes.length && view.getUint32(offset, true) === 0x04034b50) {
    const compSize = view.getUint32(offset + 18, true);
    const nameLen = view.getUint16(offset + 26, true);
    const extraLen = view.getUint16(offset + 28, true);
    const name = Buffer.from(bytes.subarray(offset + 30, offset + 30 + nameLen)).toString('utf8');
    const dataStart = offset + 30 + nameLen + extraLen;
    const dataEnd = dataStart + compSize;
    if (dataEnd > bytes.length) break;
    if (name.endsWith('.pkl')) {
      return bytes.subarray(dataStart, dataEnd);
    }
    offset = dataEnd;
  }
  return undefined;
}

export function scanModelArtifactBytes(bytes: Uint8Array): ModelScanResult {
  if (isValidSafetensors(bytes)) {
    return { format: 'safetensors', exitCode: 0, severity: 'NONE', findings: [] };
  }

  if (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04
  ) {
    const innerPkl = extractStoredZipPickle(bytes);
    if (innerPkl) return scanPickleOpcodes(innerPkl);
  }

  // Pickle v2+ (0x80) or protocol 0/1 ('c' = 0x63 GLOBAL / '(' = 0x28 MARK)
  const looksLikePickle =
    (bytes.length >= 2 && bytes[0] === 0x80) ||
    (bytes.length >= 2 && (bytes[0] === 0x63 || bytes[0] === 0x28));
  if (looksLikePickle) {
    return scanPickleOpcodes(bytes);
  }

  return { format: 'unknown', exitCode: 3, severity: 'NONE', findings: [] };
}

// Layer 5: CycloneDX 1.7 (ECMA-424) ML-BOM validation
export interface CycloneDxMlBom {
  bomFormat: string;
  specVersion: string;
  components: Array<{
    type: string;
    name: string;
    version: string;
    modelCard?: {
      modelParameters?: {
        architectureFamily?: string;
        datasets?: Array<{ ref: string }>;
      };
      quantitativeAnalysis?: {
        performanceMetrics?: Array<{ type: string; value: string }>;
      };
      considerations?: {
        technicalLimitations?: string[];
      };
    };
    data?: Array<{
      type: string;
      name: string;
      governance?: { owners?: Array<{ organization?: { name: string } }> };
    }>;
  }>;
}

export function validateCycloneDxMlBom(bom: CycloneDxMlBom): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (bom.bomFormat !== 'CycloneDX') errors.push('Invalid bomFormat (expected CycloneDX)');
  if (bom.specVersion !== '1.7') errors.push('Invalid specVersion (expected 1.7)');

  const mlModel = bom.components.find((c) => c.type === 'machine-learning-model');
  if (!mlModel) {
    errors.push('Missing component with type "machine-learning-model"');
    return { valid: false, errors };
  }

  if (!mlModel.modelCard?.modelParameters?.architectureFamily) {
    errors.push('Missing modelCard.modelParameters.architectureFamily');
  }
  if (!mlModel.modelCard?.quantitativeAnalysis?.performanceMetrics?.length) {
    errors.push('Missing modelCard.quantitativeAnalysis.performanceMetrics');
  }
  if (!mlModel.modelCard?.considerations?.technicalLimitations?.length) {
    errors.push('Missing modelCard.considerations.technicalLimitations');
  }
  const hasDataset =
    bom.components.some((c) => c.type === 'data' && c.data?.some((d) => d.type === 'dataset')) ||
    Boolean(mlModel.data?.some((d) => d.type === 'dataset'));
  if (!hasDataset) {
    errors.push('Missing CycloneDX data component with data[].type "dataset"');
  }

  return { valid: errors.length === 0, errors };
}
