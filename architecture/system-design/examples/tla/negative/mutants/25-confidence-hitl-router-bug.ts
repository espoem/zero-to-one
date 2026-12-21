import type {
  ConfidenceRouteBucket,
  HitlRouterConfig,
  HitlRouterMetrics,
  HitlRoutingDecision,
  UncertaintySignals,
} from '../../../lib/reliable-ai-core.ts';

// Seeded-bug mutant of ConfidenceHitlRouter: fail-closed threshold uses autoApproveThreshold.
export class ConfidenceHitlRouterBug {
  private readonly config: HitlRouterConfig;
  private readonly counts: Record<ConfidenceRouteBucket, number> = {
    AUTO_APPROVE: 0,
    ESCALATE_MODEL: 0,
    HITL_QUEUE: 0,
    FAIL_CLOSED: 0,
  };
  private currentHitlQueueDepth = 0;
  private totalHandlingCostUsd = 0;
  private totalExpectedAutoErrorCostUsd = 0;
  private humanOverrides = 0;
  private autoAcceptedVerified = 0;

  constructor(config: HitlRouterConfig) {
    if (
      !(
        config.hitlQueueThreshold < config.escalateModelThreshold &&
        config.escalateModelThreshold < config.autoApproveThreshold
      )
    ) {
      throw new RangeError(
        'Thresholds must satisfy hitlQueueThreshold < escalateModelThreshold < autoApproveThreshold',
      );
    }
    this.config = config;
  }

  /**
   * Combines log-probability and verifier agreement with temperature scaling.
   * Deliberately excludes verbalized LLM confidence from raising the score.
   */
  public calibrate(signals: UncertaintySignals): {
    calibratedConfidence: number;
    overconfidenceDivergence: number;
  } {
    const lp = Math.max(0.001, Math.min(0.999, signals.logprobScore));
    const va = Math.max(0.001, Math.min(0.999, signals.verifierAgreement));
    // Weighted blend favoring independent verification (0.6 verifier + 0.4 logprob)
    const rawBlended = 0.4 * lp + 0.6 * va;
    const temp = this.config.calibrationTemperature ?? 1.2;
    const logit = Math.log(rawBlended / (1 - rawBlended));
    const calibrated = 1 / (1 + Math.exp(-(logit / temp)));
    const overconfidenceDivergence =
      signals.verbalizedConfidence !== undefined
        ? Math.max(0, signals.verbalizedConfidence - calibrated)
        : 0;

    return {
      calibratedConfidence: Number(calibrated.toFixed(6)),
      overconfidenceDivergence: Number(overconfidenceDivergence.toFixed(6)),
    };
  }

  public route(signals: UncertaintySignals): HitlRoutingDecision {
    const { calibratedConfidence, overconfidenceDivergence } = this.calibrate(signals);
    const pError = 1 - calibratedConfidence;
    const expectedAutoErrorCostUsd = Number((pError * signals.errorImpactUsd).toFixed(4));

    let bucket: ConfidenceRouteBucket;
    let reason: string;
    let handlingCost = 0;

    // Seeded bug: the fail-closed cutoff is compared against autoApproveThreshold.
    if (calibratedConfidence < this.config.autoApproveThreshold) {
      bucket = 'FAIL_CLOSED';
      reason = 'BELOW_MINIMUM_CALIBRATED_CONFIDENCE';
      handlingCost = 0;
    } else if (signals.irreversibleAction) {
      // Mandatory human approval boundary for irreversible financial/external actions
      if (this.currentHitlQueueDepth >= this.config.maxHitlQueueDepth) {
        bucket = 'FAIL_CLOSED';
        reason = 'HITL_CAPACITY_EXHAUSTED_IRREVERSIBLE';
      } else {
        bucket = 'HITL_QUEUE';
        reason = 'IRREVERSIBLE_ACTION_REQUIRES_HUMAN_DIFF_APPROVAL';
        this.currentHitlQueueDepth++;
        handlingCost = this.config.humanReviewCostUsd;
      }
    } else if (
      calibratedConfidence >= this.config.autoApproveThreshold &&
      expectedAutoErrorCostUsd < this.config.humanReviewCostUsd
    ) {
      bucket = 'AUTO_APPROVE';
      reason = 'CALIBRATED_CONFIDENCE_AND_RISK_WITHIN_AUTO_BAND';
      handlingCost = 0;
      this.totalExpectedAutoErrorCostUsd += expectedAutoErrorCostUsd;
    } else if (calibratedConfidence >= this.config.escalateModelThreshold) {
      bucket = 'ESCALATE_MODEL';
      reason = 'MODERATE_UNCERTAINTY_RETRY_STRONGER_MODEL';
      handlingCost = this.config.escalationModelCostUsd;
    } else if (this.currentHitlQueueDepth < this.config.maxHitlQueueDepth) {
      bucket = 'HITL_QUEUE';
      reason = 'UNCERTAIN_ROUTED_TO_HUMAN_REVIEW';
      this.currentHitlQueueDepth++;
      handlingCost = this.config.humanReviewCostUsd;
    } else {
      bucket = 'FAIL_CLOSED';
      reason = 'HITL_QUEUE_AT_CAPACITY_SHED_SAFE';
      handlingCost = 0;
    }

    this.counts[bucket]++;
    this.totalHandlingCostUsd += handlingCost;

    return {
      bucket,
      calibratedConfidence,
      expectedAutoErrorCostUsd,
      estimatedHandlingCostUsd: Number(handlingCost.toFixed(4)),
      overconfidenceDivergence,
      reason,
    };
  }

  public recordHumanAuditOutcome(wasAutoApprovedOverridden: boolean): void {
    this.autoAcceptedVerified++;
    if (wasAutoApprovedOverridden) {
      this.humanOverrides++;
    }
  }

  public drainHitlQueue(reviewedCount: number): void {
    this.currentHitlQueueDepth = Math.max(0, this.currentHitlQueueDepth - reviewedCount);
  }

  public getMetrics(): HitlRouterMetrics {
    const totalRouted =
      this.counts.AUTO_APPROVE +
      this.counts.ESCALATE_MODEL +
      this.counts.HITL_QUEUE +
      this.counts.FAIL_CLOSED;
    return {
      totalRouted,
      counts: { ...this.counts },
      currentHitlQueueDepth: this.currentHitlQueueDepth,
      hitlQueueLoadRatio:
        totalRouted > 0 ? Number((this.counts.HITL_QUEUE / totalRouted).toFixed(4)) : 0,
      totalHandlingCostUsd: Number(this.totalHandlingCostUsd.toFixed(4)),
      totalExpectedAutoErrorCostUsd: Number(this.totalExpectedAutoErrorCostUsd.toFixed(4)),
      humanOverrides: this.humanOverrides,
      autoAcceptedVerified: this.autoAcceptedVerified,
      overrideRate:
        this.autoAcceptedVerified > 0
          ? Number((this.humanOverrides / this.autoAcceptedVerified).toFixed(4))
          : 0,
    };
  }
}
