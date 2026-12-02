/** Convert plain user text into a safe FTS5 prefix query with every term required. */
export function toFts5Query(input: string): string {
  const terms = input.normalize('NFKC').match(/[\p{L}\p{N}]+/gu) ?? [];
  return terms
    .slice(0, 12)
    .map((term) => `"${term.replace(/"/g, '""')}"*`)
    .join(' AND ');
}
