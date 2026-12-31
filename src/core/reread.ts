/** When a reading no longer counts, because the text it read has been rewritten. */

/** How much of a scene may change after a reader read it before the reading no longer counts: a fifth of its words. A polish leaves the panel standing; a rewrite asks for new eyes. */
export const REREAD = 0.2;

/** The share of words in one text that are not in the other. */
export function changedShare(older: string, newer: string): number {
  const words = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? [];
  const a = words(older), b = words(newer);
  if (!a.length && !b.length) return 0;
  const bag = new Map<string, number>();
  for (const word of a) bag.set(word, (bag.get(word) ?? 0) + 1);
  let common = 0;
  for (const word of b) { const left = bag.get(word) ?? 0; if (left > 0) { common += 1; bag.set(word, left - 1); } }
  return 1 - common / Math.max(a.length, b.length);
}

