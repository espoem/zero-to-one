// Module 10: Collaborative IaC Operations: HCP Terraform, Atlantis, GitLab State, and Saved-Plan Pipelines
import crypto from 'node:crypto';

export interface PlanArtifact {
  planId: string;
  commitSha: string;
  targetWorkspace: string;
  plannedChanges: string[];
  artifactSha256: string;
}

export interface WorkspaceRun {
  id: string;
  isSpeculative: boolean;
  acquiresStateLock: boolean;
  canMutateState: boolean;
}

export interface VarHierarchy {
  orgLevel: Record<string, string>;
  projectLevel: Record<string, string>;
  workspaceLevel: Record<string, string>;
}

export const generatePlanArtifact = (
  commitSha: string,
  workspace: string,
  changes: string[],
): { fileBuffer: Buffer; metadata: PlanArtifact } => {
  const rawContent = JSON.stringify({ commitSha, workspace, changes });
  const buffer = Buffer.from(rawContent, 'utf-8');
  const hash = crypto.createHash('sha256').update(buffer).digest('hex');

  return {
    fileBuffer: buffer,
    metadata: {
      planId: 'plan-run-9876',
      commitSha,
      targetWorkspace: workspace,
      plannedChanges: changes,
      artifactSha256: hash,
    },
  };
};

export const verifyAndApplyPlan = (buffer: Buffer, expectedMeta: PlanArtifact): boolean => {
  const calculatedHash = crypto.createHash('sha256').update(buffer).digest('hex');
  if (calculatedHash !== expectedMeta.artifactSha256) {
    throw new Error('Integrity failure: Plan artifact was tampered with between plan and apply!');
  }
  return true;
};

export const triggerRun = (runType: 'pull_request' | 'merge_commit'): WorkspaceRun => {
  if (runType === 'pull_request') {
    return {
      id: 'run-speculative-1',
      isSpeculative: true,
      acquiresStateLock: false, // Speculative plan is read-only
      canMutateState: false,
    };
  }
  return {
    id: 'run-apply-prod-1',
    isSpeculative: false,
    acquiresStateLock: true, // Apply acquires exclusive write lock
    canMutateState: true,
  };
};

export const resolveVariables = (hierarchy: VarHierarchy): Record<string, string> => {
  // Precedence: workspace overrides project, which overrides organization
  return {
    ...hierarchy.orgLevel,
    ...hierarchy.projectLevel,
    ...hierarchy.workspaceLevel,
  };
};
