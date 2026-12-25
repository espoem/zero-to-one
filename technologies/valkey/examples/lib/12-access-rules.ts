export interface CommandInfo {
  readonly categories: readonly string[];
  readonly access: 'read' | 'write';
}

interface KeyRule {
  readonly pattern: string;
  readonly read: boolean;
  readonly write: boolean;
}

/** The rules of one user or role, in the words of ACL SETUSER: `~app:* +@read -keys`. */
export class Permissions {
  private readonly commands: string[] = [];
  private readonly keys: KeyRule[] = [];

  constructor(rules: string) {
    for (const rule of rules.split(' ').filter(Boolean)) {
      const limited = /^%(R|W|RW)~(.*)$/.exec(rule);
      if (rule.startsWith('~')) this.keys.push({ pattern: rule.slice(1), read: true, write: true });
      else if (limited) {
        const [, access = '', pattern = ''] = limited;
        this.keys.push({ pattern, read: access.includes('R'), write: access.includes('W') });
      } else if (/^[+-]/.test(rule)) this.commands.push(rule);
      else throw new Error(`unknown rule ${rule}`);
    }
  }

  allows(name: string, info: CommandInfo, keys: readonly string[]): boolean {
    return (
      this.allowsCommand(name, info) &&
      keys.every((key) => this.keys.some((rule) => rule[info.access] && matches(rule.pattern, key)))
    );
  }

  /** The last rule that names the command or one of its categories decides. */
  private allowsCommand(name: string, { categories }: CommandInfo): boolean {
    const names = new Set([name, '@all', ...categories.map((category) => `@${category}`)]);
    return this.commands.findLast((rule) => names.has(rule.slice(1)))?.startsWith('+') ?? false;
  }
}

/** A user may do what its own rules or one of its roles allow. Parts of two do not add up. */
export const isAllowed = (
  sets: readonly Permissions[],
  name: string,
  info: CommandInfo,
  keys: readonly string[],
): boolean => sets.some((set) => set.allows(name, info, keys));

/** `*` stands for any text, `?` for one character. */
export function matches(pattern: string, text: string): boolean {
  let p = 0;
  let t = 0;
  let star = -1;
  let retry = 0;
  while (t < text.length) {
    // invariant: pattern[0, p) matches text[0, t)
    if (pattern[p] === '*') {
      star = p;
      retry = t;
      p += 1;
    } else if (pattern[p] === '?' || pattern[p] === text[t]) {
      p += 1;
      t += 1;
    } else if (star !== -1) {
      // Let the last star take one more character.
      retry += 1;
      t = retry;
      p = star + 1;
    } else return false;
  }
  while (pattern[p] === '*') p += 1;
  return p === pattern.length;
}
