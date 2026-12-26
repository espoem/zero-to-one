/** Reads the format of `GITHUB_OUTPUT` and `GITHUB_ENV`: `name=value`, or `name<<END` … `END`. */
export function parseEnvFile(text: string): Record<string, string> {
  const values: Record<string, string> = {};
  const lines = text.split('\n');
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]!;
    if (line === '') continue;
    const block = /^([^=]+?)<<(.+)$/.exec(line);
    if (block) {
      const end = lines.indexOf(block[2]!, index + 1);
      if (end === -1) throw new Error(`Matching delimiter not found '${block[2]}'`);
      values[block[1]!] = lines.slice(index + 1, end).join('\n');
      index = end;
      continue;
    }
    const split = line.indexOf('=');
    if (split < 1) throw new Error(`Invalid format '${line}'`);
    values[line.slice(0, split)] = line.slice(split + 1);
  }
  return values;
}
