/**
 * `marker` is the backticks and fence lines, `code` is inline code, `block` is the text between fences.
 * `quote-marker` is the `>` at the start of a quote line, `quote` is the rest of that line.
 */
export type Style = "code" | "marker" | "block" | "quote" | "quote-marker";
export type Segment = [style: Style, start: number, end: number];

const FENCE = /^([ \t]*)(`{3,}|~{3,})([^\n]*)$/;
// Up to 3 spaces, then one or more `>`, also nested like `> >`.
const QUOTE = /^( {0,3})(>(?:[ \t]?>)*)/;

/**
 * Finds inline code, fenced blocks and quote lines. A fence with no closing line runs to the end, as in Markdown.
 * Inline code in a quote is found too, so its segments overlap the quote.
 */
export function findCode(text: string): Segment[] {
  const segments: Segment[] = [];
  const add = (style: Style, start: number, end: number) => void (end > start && segments.push([style, start, end]));
  let open: { fence: string; body: number } | undefined;
  let start = 0;
  for (const line of text.split("\n")) {
    const end = start + line.length;
    const [, indent = "", fence = "", info = ""] = FENCE.exec(line) ?? [];
    if (open) {
      if (fence.startsWith(open.fence) && !info.trim()) {
        add("block", open.body, start - 1);
        add("marker", start + indent.length, end);
        open = undefined;
      }
    } else if (fence && !(fence[0] === "`" && info.includes("`"))) {
      add("marker", start + indent.length, end);
      open = { fence, body: end + 1 };
    } else {
      const [prefix, spaces = ""] = QUOTE.exec(line) ?? [];
      if (prefix) {
        add("quote-marker", start + spaces.length, start + prefix.length);
        add("quote", start + prefix.length, end);
      }
      addInline(line, start, add);
    }
    start = end + 1;
  }
  if (open) add("block", open.body, text.length);
  return segments;
}

/** Inline code starts and ends with the same number of backticks. It's matched within one line only. */
function addInline(line: string, offset: number, add: (style: Style, start: number, end: number) => void) {
  const runs = [...line.matchAll(/`+/g)].map((match) => ({ at: match.index, size: match[0].length }));
  // Where the last run of each size is. Without it, every opener with no closer scans the rest of the line.
  const last = new Map<number, number>();
  runs.forEach((run, i) => last.set(run.size, i));
  for (let i = 0; i < runs.length; i++) {
    let { at, size } = runs[i]!;
    let slashes = 0;
    while (line[at - slashes - 1] === "\\") slashes++;
    // An odd number of backslashes escapes the first backtick.
    if (slashes % 2) {
      at++;
      size--;
    }
    if (!size || (last.get(size) ?? 0) <= i) continue;
    let close = i + 1;
    while (runs[close]!.size !== size) close++;
    const end = runs[close]!.at;
    add("marker", offset + at, offset + at + size);
    add("code", offset + at + size, offset + end);
    add("marker", offset + end, offset + end + size);
    i = close;
  }
}
