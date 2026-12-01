/** URL-safe slug: "Đurđevac Blues č" → "durdevac-blues-c". */
export function slugify(input: string): string {
  return input
    .replace(/[đĐ]/g, 'd')
    .replace(/[ßẞ]/g, 'ss')
    .replace(/[æÆ]/g, 'ae')
    .replace(/[øØ]/g, 'o')
    .replace(/[łŁ]/g, 'l')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');
}

/** "Rock, 90s ,acoustic,,rock" → ["rock","90s","acoustic"] */
export function normalizeTags(input: string[] | string | undefined | null): string[] {
  const list = Array.isArray(input) ? input : (input ?? '').split(',');
  const out: string[] = [];
  for (const raw of list) {
    const t = slugify(String(raw)).slice(0, 32);
    if (t && !out.includes(t)) out.push(t);
  }
  return out.slice(0, 20);
}
