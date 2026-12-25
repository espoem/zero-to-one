# Module 10: Login and permissions

Login says who somebody is. Permissions say what they may do. Backstage separates both, and a third question is easy to miss: for whom does a plugin act?

## 1. Formal definition

| Term | Meaning |
| :-- | :-- |
| auth provider | the system that checks the person: GitHub, Google, Okta, any OpenID Connect |
| sign-in resolver | the function that maps this account to a `User` entity |
| Backstage token | a signed token with the user reference, valid for a short time |
| ownership references | the user and the groups for which they act |
| permission | the name of an action, such as `catalog.entity.delete` |
| policy | the function that decides about a permission |

```mermaid
sequenceDiagram
    participant U as browser
    participant A as auth plugin
    participant I as identity provider
    participant C as catalog plugin
    participant P as permission plugin
    U->>A: log in
    A->>I: OpenID Connect
    I->>A: profile
    A->>A: resolver finds user:default/ada
    A->>U: Backstage token
    U->>C: DELETE entity, with the token
    C->>P: may this user do it?
    P->>C: yes, if the user owns the entity
    C->>U: 204 or 403
```

## 2. Login

```yaml
auth:
  environment: production
  providers:
    github:
      production:
        clientId: ${GITHUB_CLIENT_ID}
        clientSecret: ${GITHUB_CLIENT_SECRET}
        signIn:
          resolvers:
            - resolver: userIdMatchingUserEntityAnnotation
```

The **resolver** is the sensitive part. It says which account becomes which person. A resolver that compares only the part of an e-mail address before the `@` lets `ada@other.example` become `ada`. Use a stable id. The resolver above compares the fixed node id of the GitHub account with the annotation `github.com/user-id` of the `User`. This id is a text and not the number of the account; `gh api users/<name> --jq .node_id` shows it. The older `usernameMatchingUserEntityName` is deprecated, because a user name can change its owner.

**Then vs now:** since 1.58, a program that logs in through Backstage with OpenID Connect gets a separate `id_token`. It only says who logged in. Requests to the APIs of Backstage need the `access_token`.

The user should exist in the catalog. Otherwise, this resolver refuses the login. With the option `dangerouslyAllowSignInWithoutUserInCatalog`, the login works, but without groups.

The **guest provider** needs no password. It is for development. Never set `dangerouslyAllowOutsideDevelopment` in a real environment. The demo does it, because it listens only on your own computer.

## 3. A policy

Policies work only with `permission.enabled: true`. The default is `false`, and then an installed policy is ignored and everybody may do everything. Only one line in the log says so. The [policy of this track](../examples/plugins/permission-module-owners/policy.ts):

```ts
async handle(request, user) {
  if (request.permission.attributes.action === 'read') return { result: AuthorizeResult.ALLOW };
  if (!user) return { result: AuthorizeResult.DENY };
  const claims = await this.ownership(user);
  if (isPermission(request.permission, catalogEntityDeletePermission)) {
    return createCatalogConditionalDecision(request.permission, catalogConditions.isEntityOwner({ claims }));
  }
  if (onlyForThePlatformTeam.has(request.permission.name)) {
    const allowed = claims.includes('group:default/platform');
    return { result: allowed ? AuthorizeResult.ALLOW : AuthorizeResult.DENY };
  }
  return { result: AuthorizeResult.ALLOW };
}
```

The set `onlyForThePlatformTeam` contains `scorecard.refresh`, `catalog.location.create` and `catalog.location.delete`. The last one matters: who removes a location also removes all entities that came from it, without the question for their owner.

There are three answers: `ALLOW`, `DENY` and `CONDITIONAL`. The last one contains a rule that the plugin itself evaluates, because only the catalog knows the owner of the entity.

A backend has exactly one policy. Since 1.50, the token no longer contains the groups. Ask the service `userInfo` for them; the field `user.info` of the policy is deprecated.

This policy allows everything that it does not name, so a new plugin works at once, also with an action that nobody has thought about. For a portal with sensitive actions, turn it around: end with `DENY` and list what is allowed. Remove the module `allow-all-policy` that a new project contains.

## 4. Conditions and lists

A list of ten thousand entities cannot ask the policy ten thousand times. The conditional answer solves this: the catalog turns `isEntityOwner` into a condition of its database query. Paging then stays right as well.

An own plugin with own things defines a resource type, rules with `apply` (for one thing) and `toQuery` (for the database), and registers them at `permissionsRegistry`.

In the frontend, `usePermission` hides a button. This is comfort and no protection. The backend must check too.

## 5. Act for the user

| Situation           | Credentials                                            |
| :------------------ | :----------------------------------------------------- |
| a request of a user | those of the request: `httpAuth.credentials(request)`  |
| a scheduled task    | those of the plugin: `auth.getOwnServiceCredentials()` |

When a plugin answers a user with its own credentials, the user sees everything that the plugin sees. The policy is then bypassed without an error message. This is called the **confused deputy**.

External systems get own access with `backend.auth.externalAccess`: a static token or a signed one. **The policy is never asked for a service.** Only the `accessRestrictions` of the token limit it, by plugin, permission or action. Without them, the token may do everything.

The proxy has a similar trap. An entry with a fixed token lets every user act with it. `GET` alone limits changes, but each user can still read everything that the token can read. For protected data, write a small plugin that checks the user.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The resolver that was too friendly**

- **Naive assumption / failure mode:** the login takes the name before the `@`.
- **Mechanism and observable signal:** the identity provider allowed guests from other domains. `cto@guest.example` became the user `cto` with all their groups.
- **Production practice and trade-off:** compare a stable id or the full verified address with the entity. Some users then need a correction by hand.

**Case 2: The hidden button**

- **Naive assumption / failure mode:** the delete button is not shown, so nobody can delete.
- **Mechanism and observable signal:** a script calls the API directly with a normal token, and the entity is gone.
- **Production practice and trade-off:** a policy in the backend. The frontend only avoids disappointed clicks.

## Expert and Niche Boundary Cases

- **An owner of something else — Trigger:** a user deletes an entity of another team. **Observable signal:** status 403, and 204 for an own one. **Blast radius:** without the condition: every entity. **Decision/containment rule:** answer with a condition and let the catalog find the owner. Proof: [`../examples/portal/portal.test.ts`](../examples/portal/portal.test.ts) › `"only an owner removes an entity"` asserts both answers of the running portal.
- **No user at all — Trigger:** a request without any login asks for a permission. **Observable signal:** only reading is allowed. **Blast radius:** only such requests; services with a token do not reach the policy, see [§5](#5-act-for-the-user). **Decision/containment rule:** decide about the missing user first, before you read the groups. Proof: [`../examples/owners-policy.test.ts`](../examples/owners-policy.test.ts) › `"without a user only reading is allowed"` asserts the two decisions.
- **A right for one team — Trigger:** the refresh of all scores is expensive, and only the platform team may start it. **Observable signal:** 403 for everybody else. **Blast radius:** the load on the catalog. **Decision/containment rule:** an own permission for each expensive action, and not one for the whole plugin. Proof: [`../examples/portal/portal.test.ts`](../examples/portal/portal.test.ts) › `"a user outside of the platform team cannot refresh the scores"` asserts the answer 403 through policy, token and plugin.

## Continuity

- **Previous module:** [Module 09: The frontend system](09-the-frontend-system.md).
- **Next module:** [Module 11: Deployment and operation](11-deployment-and-operation.md) brings the portal into production.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 10 of 12.
- **Owned here:** [backstage · Module 10 §3 A policy](#3-a-policy).

## Interview Drill

<details><summary>What does a sign-in resolver do?</summary>

It maps an account of the identity provider to a user of the catalog. See [§2](#2-login).

</details>

<details><summary>Which three answers can a policy give?</summary>

Allow, deny and conditional. See [§3](#3-a-policy).

</details>

<details><summary>Why does a policy answer with a condition?</summary>

Only the plugin knows the data, and a list can be filtered in one query. See [§4](#4-conditions-and-lists).

</details>

<details><summary>Is a hidden button a protection?</summary>

No, the backend has to check. See [§4](#4-conditions-and-lists).

</details>

<details><summary>What is a confused deputy in Backstage?</summary>

A plugin that answers a user with its own rights. See [§5](#5-act-for-the-user).

</details>
