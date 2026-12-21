import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DesignTokenResolver, type DTCGGroup } from './lib/14-design-token-resolver.ts';

describe('Module 14: W3C Design Tokens (DTCG 2025.10)', () => {
  it('correctly resolves token hierarchies and aliases into CSS Custom Properties', () => {
    const tokenData: DTCGGroup = {
      color: {
        brand: {
          primary: {
            $value: 'oklch(0.65 0.25 140)',
            $type: 'color',
          },
          surface: {
            $value: '{color.brand.primary}',
            $type: 'color',
          },
        },
      },
      spacing: {
        base: {
          $value: '8px',
          $type: 'dimension',
        },
      },
    };

    const resolver = new DesignTokenResolver();
    resolver.loadTokens(tokenData);

    assert.equal(resolver.resolveValue('color.brand.primary'), 'oklch(0.65 0.25 140)');
    // Alias must resolve to the target token's value
    assert.equal(resolver.resolveValue('color.brand.surface'), 'oklch(0.65 0.25 140)');
    assert.equal(resolver.resolveValue('spacing.base'), '8px');

    const css = resolver.generateCSS();
    assert(css.includes('--color-brand-primary: oklch(0.65 0.25 140);'));
    assert(css.includes('--color-brand-surface: oklch(0.65 0.25 140);'));
    assert(css.includes('--spacing-base: 8px;'));
  });

  it('negative test: rejects circular token aliases with a descriptive error', () => {
    const circularData: DTCGGroup = {
      color: {
        a: { $value: '{color.b}' },
        b: { $value: '{color.a}' },
      },
    };

    const resolver = new DesignTokenResolver();
    resolver.loadTokens(circularData);

    assert.throws(() => resolver.resolveValue('color.a'), /Circular dependency detected/);
  });
});
