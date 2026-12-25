import { coreServices, createBackendModule } from '@backstage/backend-plugin-api';
import {
  catalogConditions,
  createCatalogConditionalDecision,
} from '@backstage/plugin-catalog-backend/alpha';
import {
  catalogEntityDeletePermission,
  catalogLocationCreatePermission,
  catalogLocationDeletePermission,
} from '@backstage/plugin-catalog-common/alpha';
import {
  AuthorizeResult,
  isPermission,
  type PolicyDecision,
} from '@backstage/plugin-permission-common';
import type {
  PermissionPolicy,
  PolicyQuery,
  PolicyQueryUser,
} from '@backstage/plugin-permission-node';
import { policyExtensionPoint } from '@backstage/plugin-permission-node/alpha';

/** Removing a location also removes its entities, so the owner of an entity is not enough here. */
const onlyForThePlatformTeam = new Set([
  'scorecard.refresh',
  catalogLocationCreatePermission.name,
  catalogLocationDeletePermission.name,
]);

/** Everybody reads. Only owners remove an entity. The platform team manages locations and scores. */
export class OwnersPolicy implements PermissionPolicy {
  private readonly ownership: (user: PolicyQueryUser) => Promise<string[]>;

  constructor(ownership: (user: PolicyQueryUser) => Promise<string[]>) {
    this.ownership = ownership;
  }

  async handle(request: PolicyQuery, user?: PolicyQueryUser): Promise<PolicyDecision> {
    const { permission } = request;
    if (permission.attributes.action === 'read') return { result: AuthorizeResult.ALLOW };
    if (!user) return { result: AuthorizeResult.DENY };
    const claims = await this.ownership(user);
    if (isPermission(permission, catalogEntityDeletePermission)) {
      return createCatalogConditionalDecision(
        permission,
        catalogConditions.isEntityOwner({ claims }),
      );
    }
    if (onlyForThePlatformTeam.has(permission.name)) {
      const allowed = claims.includes('group:default/platform');
      return { result: allowed ? AuthorizeResult.ALLOW : AuthorizeResult.DENY };
    }
    return { result: AuthorizeResult.ALLOW };
  }
}

export default createBackendModule({
  pluginId: 'permission',
  moduleId: 'owners-policy',
  register(env) {
    env.registerInit({
      deps: { policy: policyExtensionPoint, userInfo: coreServices.userInfo },
      async init({ policy, userInfo }) {
        policy.setPolicy(
          new OwnersPolicy(
            async (user) => (await userInfo.getUserInfo(user.credentials)).ownershipEntityRefs,
          ),
        );
      },
    });
  },
});
