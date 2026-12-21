// Tests for the reference implementations behind the module pseudocode markers
// (Modules 01-12). Each procedure is exercised against the boundary its teaching
// module states, with no Panda CLI or network involved.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeAtoms } from '../lib/01-static-extraction.ts';
import { mergeConfigs } from '../lib/02-config-merge.ts';
import { mergeStyleObjects, sortAtomsByBreadth, propertyBreadth } from '../lib/03-style-merge.ts';
import { mapResponsive } from '../lib/04-pattern-props.ts';
import { resolveTokenGraph } from '../lib/05-token-graph.ts';
import { composeThemeDarkSelectors, mergeThemeConfig } from '../lib/06-theme-selectors.ts';
import { matchesCompound, resolveRecipe, resolveVariantProps } from '../lib/07-recipe-resolve.ts';
import { applySlotRecipe, readSlotContext } from '../lib/08-slot-recipe.ts';
import { splitCssProps } from '../lib/09-jsx-props.ts';
import { foldLiteral, foldToLiteral, isKnown } from '../lib/10-literal-fold.ts';
import { replayBuildInfo } from '../lib/11-build-info.ts';
import { audit } from '../lib/12-upgrade-audit.ts';
import { join } from 'node:path';
import { root } from './helpers/panda.ts';

describe('Module 01: atom encoding and dedupe', () => {
  test('encodeAtoms dedupes shared atoms and derives condition-prefixed class names', () => {
    const atoms = encodeAtoms([
      { p: '4', color: 'brand.600', _hover: { bg: 'blue.200' } },
      { p: '4', color: 'brand.600' },
    ]);
    assert.deepEqual(
      atoms.map((a) => a.className),
      ['p_4', 'c_brand.600', 'hover:bg_blue.200'],
    );
    // Shared atoms appear once; the stylesheet is the union of distinct triples.
    assert.equal(atoms.filter((a) => a.className === 'p_4').length, 1);
    assert.equal(atoms.find((a) => a.className === 'p_4')?.value, 'var(--spacing-4)');
    // Same property/value under another condition is a distinct atom.
    const conditional = encodeAtoms([{ bg: 'blue.200', md: { bg: 'blue.200' } }]);
    assert.deepEqual(
      conditional.map((a) => a.className),
      ['bg_blue.200', 'md:bg_blue.200'],
    );
  });
});

describe('Module 02: config merge', () => {
  test('mergeConfigs applies presets left to right with user config last', () => {
    const presetA = { theme: { colors: { red: 'r', blue: 'b' } }, preflight: false, list: [1] };
    const presetB = { theme: { colors: { blue: 'b2' } }, list: [2, 3] };
    const user = { theme: { colors: { blue: 'b3' } }, preflight: true };
    const merged = mergeConfigs([presetA, presetB], user);
    assert.deepEqual(merged, {
      theme: { colors: { red: 'r', blue: 'b3' } },
      preflight: true,
      list: [2, 3],
    });
    // Inputs are not mutated.
    assert.equal(presetA.theme.colors.blue, 'b');
    // Arrays are replaced, not concatenated, by a later layer.
    assert.deepEqual((mergeConfigs([presetA], {}) as { list: number[] }).list, [1]);
  });
});

describe('Module 03: style-object merge and breadth order', () => {
  test('mergeStyleObjects merges condition paths and sortAtomsByBreadth emits longhands last', () => {
    const merged = mergeStyleObjects(
      { color: 'orange.700', _hover: { color: 'red.500', bg: 'red.100' } },
      { color: 'orange.300', _hover: { color: 'blue.500' } },
    );
    assert.deepEqual(merged, {
      color: 'orange.300',
      _hover: { color: 'blue.500', bg: 'red.100' },
    });
    const sorted = sortAtomsByBreadth([
      { property: 'padding-top', value: '20px' },
      { property: 'padding', value: '10px' },
      { property: 'border-width', value: '1px' },
      { property: 'border-inline-end', value: '0' },
      { property: 'border-style', value: 'solid' },
      { property: 'border-inline-end-width', value: '0' },
    ]);
    const order = sorted.map((a) => a.property);
    assert.ok(order.indexOf('padding') < order.indexOf('padding-top'));
    assert.ok(order.indexOf('border-inline-end') < order.indexOf('border-width'));
    assert.ok(order.indexOf('border-width') < order.indexOf('border-inline-end-width'));
    assert.ok(order.indexOf('border-style') < order.indexOf('border-inline-end-width'));
    assert.ok(propertyBreadth('padding') > propertyBreadth('padding-top'));
  });
});

describe('Module 04: responsive pattern-prop mapping', () => {
  test('mapResponsive maps every condition value and passes scalars through', () => {
    const direction = { base: 'horizontal', md: 'vertical' } as const;
    const overflow = mapResponsive(direction, (d) => (d === 'horizontal' ? 'auto' : 'hidden'));
    assert.deepEqual(overflow, { base: 'auto', md: 'hidden' });
    assert.equal(
      mapResponsive('vertical', (d) => (d === 'horizontal' ? 'auto' : 'hidden')),
      'hidden',
    );
    // A direct equality test against the condition object is never true.
    const asUnknown: unknown = direction;
    assert.equal(asUnknown === 'horizontal', false);
  });
});

describe('Module 05: token graph resolution', () => {
  test('resolveTokenGraph resolves chained references and reports missing references and cycles', () => {
    const result = resolveTokenGraph({
      colors: {
        brand: { 600: { value: '#4f46e5' } },
        ink: { 900: { value: '#18181b' } },
        fg: { default: { value: '{colors.ink.900}' } },
        accent: { default: { value: '{colors.brand.600}' } },
      },
      sizes: {
        bad: { value: '{colors.missing}' },
        self: { value: '{sizes.self}' },
        a: { value: '{sizes.b}' },
        b: { value: '{sizes.a}' },
      },
    });
    assert.equal(result.resolved['colors.fg.default']?.value, '#18181b');
    assert.deepEqual(result.resolved['colors.fg.default']?.chain, [
      'colors.fg.default',
      'colors.ink.900',
    ]);
    assert.equal(result.resolved['colors.fg.default']?.cssVar, '--colors-fg-default');
    assert.equal(result.resolved['colors.fg.default']?.value.includes('{'), false);
    const codes = result.errors.map((e) => e.code);
    assert.ok(codes.includes('config_token_missing_reference'));
    assert.ok(codes.includes('config_token_self_reference'));
    assert.ok(codes.includes('config_token_circular_reference'));
    // Circular tokens do not produce a resolved value.
    assert.equal(result.resolved['sizes.a'], undefined);
    assert.equal(result.resolved['sizes.b'], undefined);
  });
});

describe('Module 06: theme config and selector composition', () => {
  test('mergeThemeConfig replaces only named theme entries except breakpoints', () => {
    const preset = {
      tokens: { colors: { red: '#f00' }, spacing: { 4: '1rem' } },
      breakpoints: { sm: '40rem', md: '48rem' },
    };
    const merged = mergeThemeConfig(preset, {
      tokens: { colors: { brand: '#4f46e5' } },
      breakpoints: { sm: '30rem' },
    });
    assert.deepEqual(merged.tokens, {
      colors: { brand: '#4f46e5' },
      spacing: { 4: '1rem' },
    });
    // breakpoints are the documented exception: the whole set is replaced.
    assert.deepEqual(merged.breakpoints, { sm: '30rem' });
    const extended = mergeThemeConfig(preset, {
      extend: { tokens: { colors: { brand: '#4f46e5' } } },
    });
    assert.deepEqual(extended.extend, { tokens: { colors: { brand: '#4f46e5' } } });
    const selectors = composeThemeDarkSelectors('forest', '.dark, [data-color-mode=dark]');
    assert.equal(selectors.staticThemeBlock, "[data-panda-theme='forest']");
    assert.equal(selectors.darkComposition.length, 3);
    assert.equal(
      selectors.darkComposition[1],
      "[data-panda-theme='forest']:where(.dark, [data-color-mode=dark])",
    );
  });
});

describe('Module 07: recipe resolution', () => {
  test('resolveRecipe merges defaults, variants and matching compounds only', () => {
    const recipe = {
      base: { display: 'inline-flex', px: '2' },
      variants: {
        tone: {
          neutral: { bg: 'ink.100' },
          brand: { bg: 'brand.100', color: 'brand.900' },
        },
        size: { sm: { fontSize: 'xs' }, md: { fontSize: 'sm' } },
      },
      compoundVariants: [
        { match: { tone: 'brand', size: 'md' }, style: { fontWeight: 'semibold' } },
        { match: { tone: ['neutral', 'brand'], size: 'md' }, style: { borderRadius: 'full' } },
      ],
      defaultVariants: { tone: 'neutral', size: 'sm' },
    };
    assert.deepEqual(resolveVariantProps(recipe, { tone: 'brand' }), {
      tone: 'brand',
      size: 'sm',
    });
    assert.equal(
      matchesCompound({ tone: ['neutral', 'brand'], size: 'md' }, { tone: 'brand', size: 'sm' }),
      false,
    );
    const defaults = resolveRecipe(recipe);
    assert.deepEqual(defaults, { display: 'inline-flex', px: '2', bg: 'ink.100', fontSize: 'xs' });
    const brand = resolveRecipe(recipe, { tone: 'brand', size: 'md' });
    assert.equal(brand.fontWeight, 'semibold');
    assert.equal(brand.borderRadius, 'full');
    assert.equal(brand.bg, 'brand.100');
    // The non-matching compound does not contribute its property.
    const brandSm = resolveRecipe(recipe, { tone: 'brand', size: 'sm' });
    assert.equal(brandSm.fontWeight, undefined);
  });
});

describe('Module 08: slot recipe application and context lookup', () => {
  test('applySlotRecipe distributes one resolved variant set to every slot', () => {
    const alert = {
      name: 'alert',
      slots: ['root', 'title', 'description'],
      variants: { status: { info: {}, danger: {} } },
      defaultVariants: { status: 'info' },
    };
    assert.deepEqual(applySlotRecipe(alert, { status: 'danger' }), {
      root: 'alert__root alert__root--status_danger',
      title: 'alert__title alert__title--status_danger',
      description: 'alert__description alert__description--status_danger',
    });
    const context = { recipeName: 'alert', slots: applySlotRecipe(alert) };
    assert.equal(readSlotContext(context, 'title'), 'alert__title alert__title--status_info');
    assert.throws(() => readSlotContext(undefined, 'title'), /missing its Provider/);
  });
});

describe('Module 09: JSX style-prop partition', () => {
  test('splitCssProps partitions style props, css and variants by jsxStyleProps mode', () => {
    const props = {
      bg: 'blue.500',
      px: '4',
      css: { borderRadius: 'xl' },
      rootCss: { padding: '1' },
      size: 'lg',
      id: 'x',
    };
    const all = splitCssProps(props, { mode: 'all', variantKeys: ['size'] });
    assert.deepEqual(all.styleProps, { bg: 'blue.500', px: '4' });
    assert.deepEqual(all.cssProp, { borderRadius: 'xl', padding: '1' });
    assert.deepEqual(all.variantProps, { size: 'lg' });
    assert.deepEqual(all.rest, { id: 'x' });
    const minimal = splitCssProps(props, { mode: 'minimal', variantKeys: ['size'] });
    assert.deepEqual(minimal.styleProps, {});
    assert.deepEqual(minimal.cssProp, { borderRadius: 'xl', padding: '1' });
    assert.deepEqual(minimal.rest, { bg: 'blue.500', px: '4', id: 'x' });
  });
});

describe('Module 10: literal fold', () => {
  test('foldLiteral folds named bindings, emits both ternary branches and skips unknown helpers', () => {
    const env = {
      surface: foldLiteral({
        kind: 'object',
        props: { color: { kind: 'literal', value: 'red.500' } },
      }),
    };
    assert.deepEqual(foldLiteral({ kind: 'ident', name: 'surface' }, env), env.surface);
    assert.equal(foldLiteral({ kind: 'ident', name: 'props' }, env).kind, 'unknown');
    // Open ternary: both branches survive as a Conditional.
    const open = foldLiteral({
      kind: 'ternary',
      test: { kind: 'ident', name: 'active' },
      consequent: { kind: 'literal', value: 'green.700' },
      alternate: { kind: 'literal', value: 'gray.500' },
    });
    assert.equal(open.kind, 'conditional');
    assert.equal(isKnown(open), true);
    // Closed ternary: only the selected branch remains.
    const closed = foldLiteral(
      {
        kind: 'ternary',
        test: { kind: 'literal', value: true },
        consequent: { kind: 'literal', value: 'green.700' },
        alternate: { kind: 'literal', value: 'gray.500' },
      },
      env,
    );
    assert.equal(foldToLiteral(closed), 'green.700');
    // Unknown logical left side takes the right operand (documented fallback rule).
    const logical = foldLiteral({
      kind: 'logical',
      op: '&&',
      left: { kind: 'ident', name: 'active' },
      right: { kind: 'literal', value: 'semibold' },
    });
    assert.equal(foldToLiteral(logical), 'semibold');
    // Unknown calls fold to nothing; a partial object keeps its known members.
    assert.equal(
      foldLiteral({ kind: 'call', callee: 'String', args: [{ kind: 'literal', value: 9 }] }).kind,
      'unknown',
    );
    const partial = foldLiteral({
      kind: 'object',
      props: {
        color: { kind: 'literal', value: 'red.500' },
        p: { kind: 'ident', name: 'props' },
      },
    });
    assert.equal(partial.kind, 'object');
    if (partial.kind === 'object') {
      assert.deepEqual(partial.members.color, { kind: 'value', value: 'red.500' });
      assert.equal(partial.members.p, undefined);
    }
  });
});

describe('Module 11: build-info replay', () => {
  test('replayBuildInfo hydrates reachable modules and falls back on stale build info', () => {
    const manifest = { name: '@acme/ds', files: ['../src/Button.tsx', '../src/Badge.tsx'] };
    const buildInfo = {
      schemaVersion: 1,
      fingerprint: 'fp-1',
      modules: [
        { exportName: 'Button', atoms: ['button', 'button--size_lg'] },
        { exportName: 'Badge', atoms: ['bg_brand.100'] },
        {
          exportName: 'Checkbox',
          atoms: ['checkbox__root'],
          imports: ['Label'],
        },
        { exportName: 'Label', atoms: ['label__root'] },
      ],
    };
    const all = replayBuildInfo(manifest, buildInfo, ['Button']);
    assert.equal(all.mode, 'replay');
    assert.deepEqual(all.hydratedModules, ['Button', 'Badge', 'Checkbox', 'Label']);
    const shaken = replayBuildInfo(manifest, buildInfo, ['Button'], { treeshake: true });
    assert.deepEqual(shaken.hydratedModules, ['Button']);
    assert.deepEqual(shaken.atoms, ['button', 'button--size_lg']);
    const transitive = replayBuildInfo(manifest, buildInfo, ['Checkbox'], { treeshake: true });
    assert.deepEqual(transitive.hydratedModules, ['Checkbox', 'Label']);
    const stale = replayBuildInfo(manifest, undefined, ['Button']);
    assert.deepEqual(stale, { mode: 'reextract', stale: true, hydratedModules: [], atoms: [] });
    const fingerprint = replayBuildInfo(manifest, buildInfo, ['Button'], {
      expectedFingerprint: 'fp-2',
    });
    assert.equal(fingerprint.mode, 'reextract');
    assert.throws(
      () => replayBuildInfo({ name: '@acme/ds' }, undefined, ['Button']),
      /design_system_buildinfo_stale/,
    );
  });
});

describe('Module 12: upgrade audit', () => {
  test('audit reports silent preset-base and containerSizes findings', () => {
    const project = join(root, 'examples/fixtures/v1-project');
    const findings = audit(project);
    const rules = new Map(findings.map((f) => [f.rule, f.severity]));
    assert.equal(rules.get('preset-base-missing'), 'silent');
    assert.equal(rules.get('containerSizes'), 'silent');
    assert.equal(rules.get('createStyleContext'), 'error');
    // The track's own v2 projects produce no findings.
    assert.deepEqual(audit(join(root, 'examples/react')), []);
  });
});
