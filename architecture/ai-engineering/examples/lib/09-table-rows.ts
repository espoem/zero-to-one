/**
 * Turns a table into one sentence for each row, so that each value keeps its row and its column.
 * The first column names the row.
 */
export function tableToRowSentences(
  caption: string,
  header: readonly string[],
  rows: readonly (readonly string[])[],
): string[] {
  const [keyColumn, ...valueColumns] = header;
  if (keyColumn === undefined || valueColumns.length === 0) {
    throw new RangeError('a table needs a key column and a value column');
  }
  return rows.map((row) => {
    if (row.length !== header.length) {
      throw new RangeError(`row "${row[0]}" has ${row.length} cells, expected ${header.length}`);
    }
    const [key, ...cells] = row;
    const facts = valueColumns.map((column, i) => `${column}: ${cells[i]}`);
    return `${caption}. ${keyColumn}: ${key}. ${facts.join('. ')}.`;
  });
}
