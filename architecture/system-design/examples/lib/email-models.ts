/**
 * Executable models for Module 20: Distributed Email Service (ByteByteGo Ch. 23).
 * Covers:
 *  1. Planetary capacity estimation (1B users, 730 PB/yr metadata, 1,460 PB/yr attachments,
 *     RFC 2045 Base64 4/3 wire overhead, and SHA-256 deduplication savings)
 *  2. Email authentication & deliverability evaluator: SPF (RFC 7208), DKIM (RFC 6376),
 *     DMARC (RFC 7489) strict/relaxed identifier alignment (with eTLD+1 public-suffix awareness),
 *     and ARC (RFC 8617) forwarding chain
 *  3. RFC 5322 / JWZ conversation thread tree reconstruction (`Message-Id`, `In-Reply-To`,
 *     `References[]`) handling out-of-order arrivals, missing intermediate parents, and cycle defense
 *  4. Content-Addressed Attachment Store (`SHA-256` deduplication + reference-counted GC + overwrite safety)
 *  5. Deliverability IP pool isolation (`transactional` vs `marketing`), exponential IP warm-up caps,
 *     and rolling 0.3% (0.003) spam-complaint circuit breaker (Gmail/Yahoo bulk-sender mandate)
 */

import { createHash } from 'node:crypto';
import { ContentAddressedAttachmentStore as ContentAddressedAttachmentStoreCore } from './email-core.ts';

export interface EmailStorageEstimate {
  readonly outboundEmailsPerSec: number;
  readonly inboundEmailsPerSec: number;
  readonly dailyMetadataPb: number;
  readonly annualMetadataPb: number;
  readonly dailyRawAttachmentPb: number;
  readonly annualRawAttachmentPb: number;
  readonly annualDeduplicatedAttachmentPb: number;
  readonly maxRawBinaryBytesForMimeCap: number;
}

/**
 * Computes RFC 2045 Base64 encoded payload byte size (`ceil(rawBytes / 3) * 4`,
 * plus optional 2-byte `\r\n` line breaks every 76 encoded characters).
 */
export function computeBase64WireBytes(rawBytes: number, includeMimeLineBreaks = false): number {
  if (rawBytes < 0 || !Number.isInteger(rawBytes)) {
    throw new RangeError('rawBytes must be a non-negative integer');
  }
  if (rawBytes === 0) return 0;
  const base64Chars = Math.ceil(rawBytes / 3) * 4;
  if (!includeMimeLineBreaks) return base64Chars;
  const lines = Math.ceil(base64Chars / 76);
  return base64Chars + Math.max(0, lines - 1) * 2;
}

/**
 * Planetary-scale capacity model for ByteByteGo Ch. 23 (default: 1B users, 10 sent/day,
 * 40 received/day, 50 KB metadata+body, 20% attachments at 500 KB average).
 */
export function estimateEmailStorage(options: {
  totalUsers: number;
  emailsSentPerUserDay: number;
  emailsReceivedPerUserDay: number;
  avgMetadataBytes: number;
  attachmentFraction: number;
  avgAttachmentBytes: number;
  attachmentDedupeRatio: number; // e.g. 2.5 means 2.5 logical refs per unique physical blob
  smtpMimeLimitBytes: number;
}): EmailStorageEstimate {
  const dailySent = options.totalUsers * options.emailsSentPerUserDay;
  const dailyReceived = options.totalUsers * options.emailsReceivedPerUserDay;
  const outboundEmailsPerSec = dailySent / 86_400;
  const inboundEmailsPerSec = dailyReceived / 86_400;

  const dailyMetadataBytes = dailyReceived * options.avgMetadataBytes;
  const dailyMetadataPb = dailyMetadataBytes / 1e15;
  const annualMetadataPb = dailyMetadataPb * 365;

  const dailyRawAttachmentBytes =
    dailyReceived * options.attachmentFraction * options.avgAttachmentBytes;
  const dailyRawAttachmentPb = dailyRawAttachmentBytes / 1e15;
  const annualRawAttachmentPb = dailyRawAttachmentPb * 365;
  const annualDeduplicatedAttachmentPb = annualRawAttachmentPb / options.attachmentDedupeRatio;

  // Base64 expands 3 binary bytes into 4 ASCII characters -> max raw binary is ~3/4 of MIME limit
  const maxRawBinaryBytesForMimeCap = Math.floor((options.smtpMimeLimitBytes * 3) / 4);

  return {
    outboundEmailsPerSec,
    inboundEmailsPerSec,
    dailyMetadataPb,
    annualMetadataPb,
    dailyRawAttachmentPb,
    annualRawAttachmentPb,
    annualDeduplicatedAttachmentPb,
    maxRawBinaryBytesForMimeCap,
  };
}

type AlignmentMode = 'strict' | 'relaxed';
type DmarcPolicy = 'none' | 'quarantine' | 'reject';

export interface EmailAuthInput {
  readonly headerFromDomain: string; // RFC 5322 visible `From:` domain
  readonly envelopeMailFromDomain: string; // RFC 5321 `MAIL FROM` (Return-Path)
  readonly spfPass: boolean;
  readonly dkimPass: boolean;
  readonly dkimSigningDomain: string | null; // DKIM `d=` tag
  readonly alignmentMode: AlignmentMode;
  readonly dmarcPolicy: DmarcPolicy;
  readonly trustedArcChainPass?: boolean; // RFC 8617 Authenticated Received Chain from known forwarder
}

export interface EmailAuthVerdict {
  readonly spfAlignedPass: boolean;
  readonly dkimAlignedPass: boolean;
  readonly dmarcPass: boolean;
  readonly disposition: 'accept' | 'quarantine' | 'reject';
  readonly reason: string;
}

const MULTI_LABEL_PUBLIC_SUFFIXES = new Set([
  'co.uk',
  'org.uk',
  'gov.uk',
  'ac.uk',
  'com.au',
  'co.jp',
  'com.br',
  'co.nz',
  'co.in',
]);

/**
 * Extracts the organizational domain (`eTLD+1`, RFC 7489 §3.2) respecting common two-label
 * country-code public suffixes (such as `.co.uk` and `.com.au`) so unrelated registrants
 * like `bank.co.uk` and `evil.co.uk` never align to `co.uk`.
 */
function normalizeOrgDomain(domain: string): string {
  const parts = domain.toLowerCase().trim().split('.').filter(Boolean);
  if (parts.length <= 2) return parts.join('.');
  const lastTwo = parts.slice(-2).join('.');
  const labelCount = MULTI_LABEL_PUBLIC_SUFFIXES.has(lastTwo) ? 3 : 2;
  return parts.slice(-labelCount).join('.');
}

function domainsAlign(headerFrom: string, candidate: string, mode: AlignmentMode): boolean {
  const h = headerFrom.toLowerCase().trim();
  const c = candidate.toLowerCase().trim();
  if (mode === 'strict') {
    return h === c;
  }
  return h === c || normalizeOrgDomain(h) === normalizeOrgDomain(c);
}

/**
 * Evaluates SPF (RFC 7208), DKIM (RFC 6376), DMARC identifier alignment (RFC 7489),
 * and ARC forwarding recovery (RFC 8617) for an inbound SMTP message.
 */
export function evaluateEmailAuth(input: EmailAuthInput): EmailAuthVerdict {
  const spfAlignedPass =
    input.spfPass &&
    domainsAlign(input.headerFromDomain, input.envelopeMailFromDomain, input.alignmentMode);

  const dkimAlignedPass =
    input.dkimPass &&
    input.dkimSigningDomain !== null &&
    domainsAlign(input.headerFromDomain, input.dkimSigningDomain, input.alignmentMode);

  const dmarcPass = spfAlignedPass || dkimAlignedPass;

  if (dmarcPass) {
    return {
      spfAlignedPass,
      dkimAlignedPass,
      dmarcPass: true,
      disposition: 'accept',
      reason: dkimAlignedPass ? 'DMARC pass via aligned DKIM' : 'DMARC pass via aligned SPF',
    };
  }

  // RFC 8617 ARC override for legitimate indirect mail flows (mailing lists / forwarding)
  if (input.trustedArcChainPass) {
    return {
      spfAlignedPass,
      dkimAlignedPass,
      dmarcPass: false,
      disposition: 'accept',
      reason: 'DMARC override via validated RFC 8617 ARC forwarding seal',
    };
  }

  const disposition =
    input.dmarcPolicy === 'reject'
      ? 'reject'
      : input.dmarcPolicy === 'quarantine'
        ? 'quarantine'
        : 'accept';

  return {
    spfAlignedPass,
    dkimAlignedPass,
    dmarcPass: false,
    disposition,
    reason: `DMARC fail (spfAligned=${spfAlignedPass}, dkimAligned=${dkimAlignedPass}) -> policy ${input.dmarcPolicy}`,
  };
}

export interface ThreadMessageHeader {
  readonly messageId: string;
  readonly inReplyTo: string | null;
  readonly references: readonly string[];
  readonly timestampMs: number;
  readonly subject: string;
}

export interface ThreadNode {
  readonly messageId: string;
  readonly parentId: string | null;
  readonly isPlaceholder: boolean;
  readonly children: string[];
}

/**
 * Reconstructs a deterministic conversation thread hierarchy from RFC 5322 headers
 * (`Message-Id`, `In-Reply-To`, `References[]`) inspired by the JWZ threading algorithm:
 *  - Sorts messages chronologically by `(timestampMs ASC, messageId ASC)` so parent linking
 *    and cycle breaking are strictly independent of network arrival order
 *  - Creates placeholder nodes for missing intermediate ancestors referenced in `References`
 *  - Prevents cycle creation if malformed headers contain circular `In-Reply-To` references
 */
export function reconstructThreadTree(
  messages: readonly ThreadMessageHeader[],
): ReadonlyMap<string, ThreadNode> {
  const sorted = [...messages].sort(
    (a, b) => a.timestampMs - b.timestampMs || a.messageId.localeCompare(b.messageId),
  );

  const nodes = new Map<
    string,
    { messageId: string; parentId: string | null; isPlaceholder: boolean; children: string[] }
  >();

  const ensureNode = (id: string, isPlaceholder: boolean) => {
    let existing = nodes.get(id);
    if (!existing) {
      existing = { messageId: id, parentId: null, isPlaceholder, children: [] };
      nodes.set(id, existing);
    } else if (!isPlaceholder) {
      existing.isPlaceholder = false;
    }
    return existing;
  };

  // Returns true if setting `child.parentId = candidateParentId` would create a cycle
  const createsCycle = (childId: string, candidateParentId: string): boolean => {
    let cur: string | null = candidateParentId;
    const visited = new Set<string>();
    while (cur !== null) {
      if (cur === childId) return true;
      if (visited.has(cur)) return true;
      visited.add(cur);
      cur = nodes.get(cur)?.parentId ?? null;
    }
    return false;
  };

  const linkParent = (childId: string, parentId: string) => {
    if (childId === parentId) return;
    const child = nodes.get(childId)!;
    const parent = nodes.get(parentId)!;
    if (child.parentId !== null || createsCycle(childId, parentId)) return;
    child.parentId = parentId;
    if (!parent.children.includes(childId)) {
      parent.children.push(childId);
    }
  };

  for (const msg of sorted) {
    ensureNode(msg.messageId, false);
    for (const refId of msg.references) {
      ensureNode(refId, true);
    }
    if (msg.inReplyTo) {
      ensureNode(msg.inReplyTo, true);
    }
  }

  for (const msg of sorted) {
    // Link adjacent chain in `References: [root, ..., parent]`
    for (let i = 0; i + 1 < msg.references.length; i++) {
      const ancestor = msg.references[i]!;
      const descendant = msg.references[i + 1]!;
      linkParent(descendant, ancestor);
    }

    const explicitParent = msg.inReplyTo ?? msg.references.at(-1) ?? null;
    if (explicitParent) {
      linkParent(msg.messageId, explicitParent);
    }
  }

  return nodes;
}

export { DeliverabilityPoolGuard, computeWarmupDailyCap } from './email-core.ts';
export { ContentAddressedAttachmentStore as ContentAddressedAttachmentStoreCore } from './email-core.ts';

export class ContentAddressedAttachmentStore extends ContentAddressedAttachmentStoreCore {
  constructor() {
    super((content) => createHash('sha256').update(content).digest('hex'));
  }
}
