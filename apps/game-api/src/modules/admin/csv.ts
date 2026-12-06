/**
 * RFC 4180 CSV with spreadsheet formula-injection protection: cells starting with
 * = + - @ (even after leading whitespace) or tab/CR are prefixed with an apostrophe
 * so Excel/Sheets treat them as literal text.
 */
export const CSV_BOM = '\uFEFF';

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let text = Array.isArray(value) ? value.join('|') : String(value);
  if (/^\s*[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function csvLine(cells: readonly unknown[]): string {
  return `${cells.map(csvCell).join(',')}\r\n`;
}

export function toCsv(headers: string[], rows: Array<Array<unknown>>): string {
  // BOM so Excel opens UTF-8 names (e.g. accented characters) correctly.
  return `${CSV_BOM}${[headers, ...rows].map(csvLine).join('')}`;
}
