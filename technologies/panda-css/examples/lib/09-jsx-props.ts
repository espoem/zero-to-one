// Reference model of Module 09's JSX style-prop partition. `jsxStyleProps`
// controls whether generic style props are extracted; the `css` prop and keys
// ending in `Css` are always read, and variant props are split from DOM props.
export type JsxStylePropsMode = 'all' | 'minimal' | 'none';

export interface PropPartition {
  styleProps: Record<string, unknown>;
  cssProp: Record<string, unknown> | undefined;
  variantProps: Record<string, unknown>;
  rest: Record<string, unknown>;
}

export const CSS_PROPERTIES = new Set([
  'bg',
  'color',
  'p',
  'px',
  'py',
  'pt',
  'm',
  'mx',
  'w',
  'h',
  'display',
  'fontWeight',
]);

/**
 * Split component props into style props, the merged `css` object, recipe variant
 * props, and remaining DOM props according to the configured `jsxStyleProps` mode.
 */
export function splitCssProps(
  props: Record<string, unknown>,
  options: {
    mode?: JsxStylePropsMode;
    variantKeys?: readonly string[];
  } = {},
): PropPartition {
  const mode = options.mode ?? 'all';
  const variantKeys = new Set(options.variantKeys ?? []);
  const styleProps: Record<string, unknown> = {};
  const variantProps: Record<string, unknown> = {};
  const rest: Record<string, unknown> = {};
  let cssProp: Record<string, unknown> | undefined;

  for (const [key, value] of Object.entries(props)) {
    if (key === 'css') {
      cssProp = value as Record<string, unknown> | undefined;
      continue;
    }
    if (key.endsWith('Css')) {
      const extra = value as Record<string, unknown>;
      cssProp = cssProp ? { ...cssProp, ...extra } : { ...extra };
      continue;
    }
    if (variantKeys.has(key)) {
      variantProps[key] = value;
      continue;
    }
    if (mode === 'all' && CSS_PROPERTIES.has(key)) {
      styleProps[key] = value;
      continue;
    }
    rest[key] = value;
  }
  return { styleProps, cssProp, variantProps, rest };
}
