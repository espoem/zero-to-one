export interface DTCGToken {
  $value: string;
  $type?: string;
  $description?: string;
}

export type DTCGGroup = {
  [key: string]: DTCGToken | DTCGGroup | string | undefined;
};

export class DesignTokenResolver {
  private flatTokens = new Map<string, string>();

  loadTokens(group: DTCGGroup, prefix = ''): void {
    for (const [key, value] of Object.entries(group)) {
      if (key.startsWith('$')) continue;
      const path = prefix ? `${prefix}.${key}` : key;
      if (typeof value === 'object' && value !== null) {
        if ('$value' in value) {
          this.flatTokens.set(path, (value as DTCGToken).$value);
        } else {
          this.loadTokens(value as DTCGGroup, path);
        }
      }
    }
  }

  resolveValue(path: string, visited = new Set<string>()): string {
    if (visited.has(path)) {
      throw new Error(`Circular dependency detected in design token alias: ${path}`);
    }
    visited.add(path);

    const rawValue = this.flatTokens.get(path);
    if (!rawValue) {
      throw new Error(`Token not found: ${path}`);
    }

    // Check for alias syntax: "{color.brand.primary}"
    const aliasMatch = rawValue.match(/^\{([^}]+)\}$/);
    if (aliasMatch) {
      const targetPath = aliasMatch[1]!;
      // seeded bug: returns the alias token verbatim instead of resolving it
      return `{${targetPath}}`;
    }

    return rawValue;
  }

  generateCSS(): string {
    const lines: string[] = [':root {'];
    for (const [path] of this.flatTokens) {
      const resolved = this.resolveValue(path);
      const varName = `--${path.replace(/\./g, '-')}`;
      lines.push(`  ${varName}: ${resolved};`);
    }
    lines.push('}');
    return lines.join('\n');
  }
}
