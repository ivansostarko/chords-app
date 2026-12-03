/**
 * Splits a song body into renderable segments:
 *  - text      → lyrics + chords, rendered by ChordSheetJS
 *  - intro     → an explicitly marked intro, rendered with the song's input format
 *  - tab       → ASCII tablature ({start_of_tab}/{sot} … {end_of_tab}/{eot}), rendered monospace
 *  - alphatex  → notation/tab in alphaTex ({start_of_alphatex} … {end_of_alphatex}), rendered by alphaTab
 * Pure function — unit tested in tests/segments.test.ts.
 */
export type Segment =
  | { type: 'text'; source: string }
  | { type: 'intro'; label: string; source: string }
  | { type: 'tab'; label: string; source: string }
  | { type: 'alphatex'; label: string; source: string };

const START = /^\s*\{\s*(start_of_tab|sot|start_of_alphatex|start_of_intro|soi)\s*(?::\s*([^}]*))?\}\s*$/i;
const END: Record<string, RegExp> = {
  tab: /^\s*\{\s*(end_of_tab|eot)\s*\}\s*$/i,
  alphatex: /^\s*\{\s*end_of_alphatex\s*\}\s*$/i,
  intro: /^\s*\{\s*(end_of_intro|eoi)\s*\}\s*$/i,
};

export function splitSegments(content: string): Segment[] {
  const lines = content.replace(/\r\n?/g, '\n').split('\n');
  const segments: Segment[] = [];
  let buffer: string[] = [];
  let block: { type: 'tab' | 'alphatex' | 'intro'; label: string; lines: string[] } | null = null;

  const flushText = () => {
    const source = buffer.join('\n');
    if (source.trim()) segments.push({ type: 'text', source });
    buffer = [];
  };

  for (const line of lines) {
    if (block) {
      if (END[block.type]!.test(line)) {
        segments.push({ type: block.type, label: block.label, source: trimBlankEdges(block.lines).join('\n') });
        block = null;
      } else {
        block.lines.push(line);
      }
      continue;
    }
    const m = START.exec(line);
    if (m) {
      flushText();
      const start = m[1]!.toLowerCase();
      const kind = start === 'start_of_alphatex' ? 'alphatex' : start === 'start_of_intro' || start === 'soi' ? 'intro' : 'tab';
      block = { type: kind, label: (m[2] ?? '').trim(), lines: [] };
      continue;
    }
    buffer.push(line);
  }
  // Unterminated block: treat what we collected as the block anyway (forgiving for editors).
  if (block) segments.push({ type: block.type, label: block.label, source: trimBlankEdges(block.lines).join('\n') });
  flushText();
  return segments;
}

function trimBlankEdges(lines: string[]): string[] {
  let a = 0;
  let b = lines.length;
  while (a < b && !lines[a]!.trim()) a++;
  while (b > a && !lines[b - 1]!.trim()) b--;
  return lines.slice(a, b);
}
