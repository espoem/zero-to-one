// Seeded-bug spec: registerManifest indexes referrers under the manifest media type, so referrerQueriesMatchSubjectGraph must fail (exit 12).
// Bounds: filter in {all, sig, sbom}; at most 2 queries per run.
// Unmodeled: registry GC, OCI index platform resolution, digest validation on upload, and annotation fields beyond artifactType.
// Implementation: technologies/containers/examples/ts/lib/containers-model.ts (OciReferrersGraph).
import {
  OciReferrersGraph,
  createDescriptor,
  type OciManifest,
} from './mutants/oci-referrers-bug.ts';

type Filter = 'all' | 'sig' | 'sbom';

let lastFilter: 'none' | Filter = 'none';
let answerCount: 'unset' | 'zero' | 'one' | 'two' | 'other' = 'unset';
let steps: 0 | 1 | 2 = 0;

const buildGraph = (): { graph: OciReferrersGraph; subjectDigest: string } => {
  const graph = new OciReferrersGraph();
  const base = createDescriptor('application/vnd.oci.image.manifest.v1+json', '{"layers":[]}');
  const sigManifest: OciManifest = {
    schemaVersion: 2,
    mediaType: 'application/vnd.oci.image.manifest.v1+json',
    config: createDescriptor('application/vnd.oci.empty.v1+json', '{}'),
    layers: [createDescriptor('application/vnd.dev.cosign.simplesigning.v1+json', '{"sig":"a"}')],
    subject: base,
    annotations: {
      'org.opencontainers.image.artifactType': 'application/vnd.dev.cosign.artifact.sig.v1+json',
    },
  };
  const sigDesc = createDescriptor(sigManifest.mediaType, 'sig-manifest');
  sigDesc.annotations = sigManifest.annotations;
  graph.registerManifest(sigManifest, sigDesc);

  const sbomManifest: OciManifest = {
    schemaVersion: 2,
    mediaType: 'application/vnd.oci.image.manifest.v1+json',
    config: createDescriptor('application/vnd.oci.empty.v1+json', '{}'),
    layers: [createDescriptor('application/spdx+json', '{"spdxVersion":"SPDX-2.3"}')],
    subject: base,
    annotations: { 'org.opencontainers.image.artifactType': 'application/spdx+json' },
  };
  const sbomDesc = createDescriptor(sbomManifest.mediaType, 'sbom-manifest');
  sbomDesc.annotations = sbomManifest.annotations;
  graph.registerManifest(sbomManifest, sbomDesc);

  return { graph, subjectDigest: base.digest };
};

export const queryReferrers = (filter: Filter) => {
  if (steps >= 2) return;
  const { graph, subjectDigest } = buildGraph();
  const filterType =
    filter === 'sig'
      ? 'application/vnd.dev.cosign.artifact.sig.v1+json'
      : filter === 'sbom'
        ? 'application/spdx+json'
        : undefined;
  const result = graph.getReferrers(subjectDigest, filterType);
  lastFilter = filter;
  answerCount =
    result.length === 0
      ? 'zero'
      : result.length === 1
        ? 'one'
        : result.length === 2
          ? 'two'
          : 'other';
  steps = (steps + 1) as 0 | 1 | 2;
};

// Invariant: [Module 05 §4.2](../../../../modules/05-oci-image-spec.md#42-the-referrers-api)
// Querying the subject digest returns both attached referrers, and filtering by artifact type returns exactly the one matching descriptor.
export const referrerQueriesMatchSubjectGraph = (): boolean => {
  if (lastFilter === 'all') return answerCount === 'two';
  if (lastFilter === 'sig') return answerCount === 'one';
  if (lastFilter === 'sbom') return answerCount === 'one';
  return true;
};
