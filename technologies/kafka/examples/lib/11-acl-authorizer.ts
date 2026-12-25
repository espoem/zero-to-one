import { BlockList, isIP } from 'node:net';

export type Operation =
  | 'All'
  | 'Read'
  | 'Write'
  | 'Create'
  | 'Delete'
  | 'Alter'
  | 'Describe'
  | 'DescribeConfigs'
  | 'AlterConfigs';

export type ResourceType = 'Topic' | 'Group' | 'Cluster' | 'TransactionalId';

export interface Acl {
  readonly permission: 'Allow' | 'Deny';
  /** `User:*` means everyone. */
  readonly principal: string;
  /** An IP address, a range such as `10.1.0.0/16`, or `*`. */
  readonly host: string;
  readonly operation: Operation;
  readonly resourceType: ResourceType;
  readonly pattern: 'Literal' | 'Prefixed';
  /** The literal name `*` means every resource of the type. */
  readonly name: string;
}

export interface AccessRequest {
  readonly principal: string;
  readonly host: string;
  readonly operation: Exclude<Operation, 'All'>;
  readonly resourceType: ResourceType;
  readonly name: string;
}

export interface AuthorizerOptions {
  readonly superUsers?: readonly string[];
  /** The broker setting `allow.everyone.if.no.acl.found`. */
  readonly allowIfNoAcl?: boolean;
}

/** An Allow for one of these operations also allows the operation in the key. */
const IMPLIED_BY: Partial<Record<Operation, readonly Operation[]>> = {
  Describe: ['Read', 'Write', 'Delete', 'Alter'],
  DescribeConfigs: ['AlterConfigs'],
};

/** Decides like the StandardAuthorizer of Kafka. */
export class AclAuthorizer {
  private readonly byPattern: ReadonlyMap<string, readonly Acl[]>;
  private readonly superUsers: readonly string[];
  private readonly allowIfNoAcl: boolean;

  constructor(
    acls: readonly Acl[],
    { superUsers = [], allowIfNoAcl = false }: AuthorizerOptions = {},
  ) {
    this.byPattern = Map.groupBy(acls, (acl) =>
      patternKey(acl.resourceType, acl.pattern, acl.name),
    );
    this.superUsers = superUsers;
    this.allowIfNoAcl = allowIfNoAcl;
  }

  allows(request: AccessRequest): boolean {
    if (this.superUsers.includes(request.principal)) return true;
    const found = this.aclsFor(request);
    if (found.length === 0) return this.allowIfNoAcl;
    const matching = found.filter((acl) => matches(acl, request));
    return (
      matching.every((acl) => acl.permission === 'Allow') &&
      matching.some((acl) => acl.permission === 'Allow')
    );
  }

  /** All rules whose pattern covers the resource, whoever they are for. */
  private aclsFor({ resourceType, name }: AccessRequest): Acl[] {
    const keys = [
      patternKey(resourceType, 'Literal', '*'),
      ...(name === '*' ? [] : [patternKey(resourceType, 'Literal', name)]),
    ];
    for (let length = 1; length <= name.length; length += 1) {
      keys.push(patternKey(resourceType, 'Prefixed', name.slice(0, length)));
    }
    return keys.flatMap((key) => this.byPattern.get(key) ?? []);
  }
}

function patternKey(type: ResourceType, pattern: Acl['pattern'], name: string): string {
  return `${type}:${pattern}:${name}`;
}

function matches(acl: Acl, request: AccessRequest): boolean {
  return (
    (acl.principal === request.principal || acl.principal === 'User:*') &&
    hostMatches(acl.host, request.host) &&
    operationMatches(acl, request.operation)
  );
}

function hostMatches(rule: string, host: string): boolean {
  if (rule === '*' || rule === host) return true;
  const [network = '', prefix] = rule.split('/');
  if (prefix === undefined) return false;
  const family = isIP(host) === 6 ? 'ipv6' : 'ipv4';
  if (isIP(network) !== isIP(host)) return false;
  const range = new BlockList();
  range.addSubnet(network, Number(prefix), family);
  return range.check(host, family);
}

function operationMatches({ operation, permission }: Acl, requested: Operation): boolean {
  if (operation === 'All' || operation === requested) return true;
  return permission === 'Allow' && (IMPLIED_BY[requested]?.includes(operation) ?? false);
}
