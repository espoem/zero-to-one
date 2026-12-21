// Reference model of Module 06's theme-config merge and theme/dark selector
// composition. In v2, a theme key written without `extend` replaces only that named
// entry (e.g. `tokens.colors`), except `breakpoints`, which still replaces the whole set.
export type ThemeValue = Record<string, unknown>;

export interface ThemeConfig {
  extend?: Record<string, unknown>;
  tokens?: Record<string, unknown>;
  breakpoints?: Record<string, unknown>;
  [key: string]: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function mergeDeep(
  base: Record<string, unknown>,
  override: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(override)) {
    if (value === undefined) continue;
    const previous = out[key];
    out[key] = isRecord(previous) && isRecord(value) ? mergeDeep(previous, value) : value;
  }
  return out;
}

/**
 * Merge a user `theme` block into a preset theme using v2 replacement semantics:
 * `tokens.<entry>` replaces only that entry, `breakpoints` replaces the whole set,
 * and `extend` deep-merges. Other keys are replaced by the user value.
 */
export function mergeThemeConfig(
  presetTheme: Record<string, unknown>,
  userTheme: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...presetTheme };
  const extend = isRecord(userTheme.extend) ? userTheme.extend : {};
  const userTokens = isRecord(userTheme.tokens) ? userTheme.tokens : {};
  const presetTokens = isRecord(out.tokens) ? out.tokens : {};
  const presetExtend = isRecord(out.extend) ? out.extend : {};

  // `extend` applies on top of preset values.
  if (Object.keys(extend).length > 0) {
    out.extend = mergeDeep(presetExtend, extend);
  }
  // Non-extend `tokens` replaces only the named entries (colors, spacing, ...).
  if (Object.keys(userTokens).length > 0) {
    out.tokens = { ...presetTokens, ...userTokens };
  }
  // `breakpoints` without `extend` is the documented exception: replace the whole set.
  if (userTheme.breakpoints !== undefined) {
    out.breakpoints = userTheme.breakpoints;
  }
  for (const [key, value] of Object.entries(userTheme)) {
    if (key === 'extend' || key === 'tokens' || key === 'breakpoints') continue;
    out[key] = value;
  }
  return out;
}

export interface ThemeSelectors {
  staticThemeBlock: string;
  darkComposition: string[];
}

/** Emit the three selector shapes that let `.dark` sit above, on, or inside a theme. */
export function composeThemeDarkSelectors(theme: string, dark: string): ThemeSelectors {
  const themeSelector = `[data-panda-theme='${theme}']`;
  const darkSelector = `:where(${dark})`;
  return {
    staticThemeBlock: themeSelector,
    darkComposition: [
      `${darkSelector} ${themeSelector}`,
      `${themeSelector}${darkSelector}`,
      `${themeSelector} ${darkSelector}`,
    ],
  };
}
