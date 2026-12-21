// Reference model of Module 02's config resolution rule:
// resolved = merge(presets[0], ..., presets[n-1], userConfig), left to right.
export type ConfigObject = Record<string, unknown>;

function isPlainObject(value: unknown): value is ConfigObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function mergeLayer(base: ConfigObject, override: ConfigObject): ConfigObject {
  const out: ConfigObject = { ...base };
  for (const [key, value] of Object.entries(override)) {
    if (value === undefined) continue;
    const previous = out[key];
    out[key] =
      isPlainObject(previous) && isPlainObject(value) ? mergeLayer(previous, value) : value;
  }
  return out;
}

/** Merge preset configs left to right, with the user config applied last. */
export function mergeConfigs(
  presets: readonly ConfigObject[],
  userConfig: ConfigObject,
): ConfigObject {
  let resolved: ConfigObject = {};
  for (const preset of presets) resolved = mergeLayer(resolved, preset);
  return mergeLayer(resolved, userConfig);
}
