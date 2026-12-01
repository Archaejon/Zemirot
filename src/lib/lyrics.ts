/** One line of a song: the Hebrew and its reading, or a stanza break. */
export interface LyricRow {
  he: string;
  tr: string;
  gap?: boolean;
}

/**
 * Pair each Hebrew line with the transliterated line at the same index.
 *
 * Transliteration keeps the source newlines, so line i of the reading belongs
 * with Hebrew line i. Runs of blank lines collapse into one stanza break, and
 * breaks at the end are dropped.
 */
export function alignedLines(hebrew: string, translit: string): LyricRow[] {
  const heLines = hebrew.split("\n");
  const trLines = translit.split("\n");
  const rows: LyricRow[] = [];
  for (let index = 0; index < Math.max(heLines.length, trLines.length); index++) {
    const he = heLines[index] ?? "";
    const tr = trLines[index] ?? "";
    const blank = !he.trim() && !tr.trim();
    if (blank && (rows.length === 0 || rows[rows.length - 1].gap)) continue;
    rows.push(blank ? { he: "", tr: "", gap: true } : { he, tr });
  }
  while (rows.length > 0 && rows[rows.length - 1].gap) rows.pop();
  return rows;
}
