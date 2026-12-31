import { Platform } from "react-native";
import { findCode, type Segment, type Style } from "./parse";

// The plugin compiles without lib.dom (it also loads on iOS and Android), so the DOM it uses is declared here.
type ValueRange = { collapsed: boolean; disconnect(): void };
type Input = {
  value: string;
  isConnected: boolean;
  matches?(selector: string): boolean;
  createValueRange(start: number, end: number): ValueRange;
};
type DomNode = {
  nodeName: string;
  nodeValue: string | null;
  childNodes: Iterable<DomNode>;
  parentElement: DomNode | null;
  contains(node: DomNode): boolean;
  matches?(selector: string): boolean;
  getAttribute?(name: string): string | null;
};
type Editor = DomNode & { isConnected: boolean; matches(selector: string): boolean };
type TextRange = { startContainer: DomNode; startOffset: number; endContainer: DomNode; endOffset: number };
type Ranges = {
  priority: number;
  add(range: ValueRange | TextRange): void;
  delete(range: ValueRange | TextRange): void;
};
type Highlights = Record<Style, Ranges>;
type StyleEl = { textContent: string | null; remove(): void };

declare const document: {
  querySelectorAll(selector: string): Iterable<Editor>;
  head: { appendChild(el: StyleEl): void };
  createElement(tag: "style"): StyleEl;
  addEventListener(type: string, listener: (event: { target: unknown }) => void, capture: boolean): void;
  removeEventListener(type: string, listener: (event: { target: unknown }) => void, capture: boolean): void;
};
declare const StaticRange: new (init: TextRange) => TextRange;
declare const MutationObserver: new (callback: (records: { target: DomNode; removedNodes: Iterable<DomNode> }[]) => void) => {
  observe(node: DomNode, options: {
    childList: boolean;
    subtree?: boolean;
    characterData?: boolean;
    attributeFilter?: string[];
  }): void;
  disconnect(): void;
};
declare const HTMLTextAreaElement: { prototype: object };
declare const Highlight: new () => Ranges;
declare const CSS: { highlights?: { set(name: string, ranges: Ranges): void; delete(name: string): void } };

// These markers are internal to Paseo. Other prompt editors share the same editor attribute.
const COMPOSER = "textarea[data-composer-input]";
const ROOT = '[data-testid="message-input-root"]';
const EDITOR = `${ROOT} [data-prompt-editor]`;
// Drafts over these limits stay plain. The browser updates every range on each key, so thousands of them slow typing.
const MAX_LENGTH = 50_000;
const MAX_RANGES = 3_000;
// Each line of a textarea is its own node, and on each key the browser finds every range by walking the lines before
// it. This caps the lines walked for both ends of all ranges together. 6 million costs about 20 ms per key, as much
// as a 50,000-character draft with code all over it.
const MAX_WALK = 6_000_000;

// Only colors that theme plugins can set. Paseo's syntax colors come from a separate setting and can clash with the
// theme. An accent alone can be too faint to read, so it's mixed with the text color.
const CODE = "color: color-mix(in srgb, var(--colors-accent), var(--colors-foreground));";
const MARKER = "color: color-mix(in srgb, var(--colors-foreground) 60%, transparent);";
const BACKGROUND = "background-color: color-mix(in srgb, var(--colors-surface2), var(--colors-foreground) 6%);";
// Quotes get muted text and no background, so they don't look like code.
const QUOTE = "color: color-mix(in srgb, var(--colors-foreground) 72%, transparent);";
// The empty animation changes nothing. It makes the browser report each message box that appears on screen.
const styles = (name: string) => {
  const selector = (style: Style) => {
    const pseudo = `::highlight(${name}-${style})`;
    return `${COMPOSER}${pseudo}, ${EDITOR} ${pseudo}`;
  };
  return `
@keyframes ${name} { from {} }
${COMPOSER}, ${EDITOR} { animation: ${name} 1ms; }
${selector("code")} { ${CODE} ${BACKGROUND} }
${selector("marker")} { ${MARKER} ${BACKGROUND} }
${selector("block")} { ${BACKGROUND} }
${selector("quote")} { ${QUOTE} }
${selector("quote-marker")} { ${MARKER} }
`;
};

/**
 * Colors code in Paseo's message boxes with CSS highlights. The text and the box itself stay untouched.
 */
export function highlightComposer(): () => void {
  if (Platform.OS !== "web" || typeof document === "undefined" || typeof CSS === "undefined") return () => {};
  const registry = CSS.highlights;
  const textarea =
    typeof HTMLTextAreaElement !== "undefined" &&
    typeof (HTMLTextAreaElement.prototype as Partial<Input>).createValueRange === "function";
  const rich = typeof StaticRange === "function" && typeof MutationObserver === "function";
  if (!registry || typeof Highlight !== "function" || (!textarea && !rich)) return () => {};

  // Each connected host runs its own copy of the plugin in the same page. With its own names, a copy can stop
  // without taking the others' highlights away.
  const name = `composer-highlight-${Math.random().toString(36).slice(2)}`;
  const highlights: Highlights = {
    code: new Highlight(),
    marker: new Highlight(),
    block: new Highlight(),
    quote: new Highlight(),
    "quote-marker": new Highlight(),
  };
  // Code in a quote overlaps the quote. The higher priority keeps the code style on top.
  highlights.code.priority = highlights.marker.priority = 1;
  for (const [style, ranges] of Object.entries(highlights)) registry.set(`${name}-${style}`, ranges);
  const editors = new Map<Editor, () => void>();
  const attach = (editor: Editor) => {
    if (editors.has(editor) || !editor.isConnected) return;
    editors.set(editor, watchEditor(editor, highlights, () => editors.delete(editor)));
  };
  const painted = new Map<Input, { text: string; ranges: Array<[Style, ValueRange]> }>();

  const clear = (input: Input) => {
    for (const [style, range] of painted.get(input)?.ranges ?? []) {
      highlights[style].delete(range);
      range.disconnect();
    }
    painted.delete(input);
  };
  const paint = (input: Input) => {
    const text = input.value;
    const last = painted.get(input);
    // Same text, but the ranges collapsed: the box moved in the page, or its text was swapped and swapped back.
    if (last?.text === text && !last.ranges[0]?.[1].collapsed) return;
    clear(input);
    // Saved before the ranges are made, so cleanup finds them even if the browser throws halfway.
    const ranges: Array<[Style, ValueRange]> = [];
    painted.set(input, { text, ranges });
    for (const [style, start, end] of segmentsFor(text)) {
      const range = input.createValueRange(start, end);
      ranges.push([style, range]);
      highlights[style].add(range);
    }
  };
  const onEvent = ({ target }: { target: unknown }) => {
    const input = target as Input | Editor;
    if (rich && input.matches?.(EDITOR)) attach(input as Editor);
    if (!textarea) return;
    // A textarea can leave the page or get new text silently. Copy the list because painting changes it.
    const boxes = new Set(painted.keys());
    if (input.matches?.(COMPOSER)) boxes.add(input as Input);
    for (const box of boxes) {
      // A box that lost the marker isn't a message box anymore.
      if (box.isConnected && box.matches?.(COMPOSER)) paint(box);
      else clear(box);
    }
  };

  // On older versions, Paseo sets the textarea value for send, history and drafts. That fires selectionchange when the
  // caret moves. Setting the text puts the caret at the end, so nothing fires when the box is focused and gets cleared,
  // or isn't focused and the new text ends where the caret was. Then the next event from anywhere repaints the box.
  const events = ["input", "animationstart"];
  if (textarea) events.push("selectionchange");
  for (const type of events) document.addEventListener(type, onEvent, true);
  const style = document.createElement("style");
  style.textContent = styles(name);
  document.head.appendChild(style);
  // A second host can load while another copy's discovery animation is already on the page.
  if (rich) for (const editor of document.querySelectorAll(EDITOR)) attach(editor);
  return () => {
    for (const type of events) document.removeEventListener(type, onEvent, true);
    for (const stop of editors.values()) stop();
    for (const input of painted.keys()) clear(input);
    for (const style of Object.keys(highlights)) registry.delete(`${name}-${style}`);
    style.remove();
  };
}

function segmentsFor(text: string): Segment[] {
  if (text.length > MAX_LENGTH) return [];
  const segments = findCode(text);
  return segments.length <= MAX_RANGES && walked(text, segments) <= MAX_WALK ? segments : [];
}

/** How many line breaks the browser walks past to find all the ranges, counting both ends of each. */
function walked(text: string, segments: Segment[]): number {
  const breaks: number[] = [];
  for (let at = text.indexOf("\n"); at !== -1; at = text.indexOf("\n", at + 1)) breaks.push(at);
  const before = (offset: number) => {
    let low = 0;
    let high = breaks.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (breaks[middle]! < offset) low = middle + 1;
      else high = middle;
    }
    return low;
  };
  return segments.reduce((sum, [, start, end]) => sum + before(start) + before(end), 0);
}

/** One paragraph per line. Pill labels can differ from their source, so leave a gap for each pill. */
function editorRanges(editor: Editor): Array<[Style, TextRange]> {
  const runs: { node: DomNode; start: number; end: number }[] = [];
  let text = "";
  let firstLine = true;
  function read(parent: DomNode) {
    for (const node of parent.childNodes) {
      if (text.length > MAX_LENGTH) return;
      if (node.nodeName === "#text") {
        const start = text.length;
        text += node.nodeValue ?? "";
        if (start < text.length) runs.push({ node, start, end: text.length });
        continue;
      }
      const source = node.getAttribute?.("data-token-source");
      if (source != null) {
        text += source;
        continue;
      }
      // ProseMirror adds a trailing break to empty lines and a separator after some pills.
      if (node.matches?.('br, img, .ProseMirror-widget, [contenteditable="false"]')) continue;
      if (node.nodeName === "P") {
        if (!firstLine) text += "\n";
        firstLine = false;
      }
      read(node);
    }
  }
  read(editor);

  const ranges: Array<[Style, TextRange]> = [];
  // Segments start in source order. A quote can overlap inline code, so advance only past its start.
  let first = 0;
  for (const [style, start, end] of segmentsFor(text)) {
    while (first < runs.length && runs[first]!.end <= start) first++;
    for (let i = first; i < runs.length && runs[i]!.start < end; i++) {
      if (ranges.length === MAX_RANGES) return [];
      const run = runs[i]!;
      ranges.push([
        style,
        {
          startContainer: run.node,
          startOffset: Math.max(start, run.start) - run.start,
          endContainer: run.node,
          endOffset: Math.min(end, run.end) - run.start,
        },
      ]);
    }
  }
  return ranges;
}

function watchEditor(editor: Editor, highlights: Highlights, forget: () => void) {
  let ranges: Array<[Style, TextRange]> = [];
  const clear = () => {
    for (const [style, range] of ranges) highlights[style].delete(range);
    ranges = [];
  };
  const paint = () => {
    clear();
    // Static ranges don't track edits. Even a replacement with identical text can have new nodes.
    for (const [style, init] of editorRanges(editor)) {
      const range = new StaticRange(init);
      ranges.push([style, range]);
      highlights[style].add(range);
    }
  };
  const stop = () => {
    observer.disconnect();
    clear();
    forget();
  };
  const observer = new MutationObserver((records) => {
    if (!editor.isConnected || !editor.matches(EDITOR)) return stop();
    let dirty = false;
    let moved = false;
    for (const { target, removedNodes } of records) {
      if (editor.contains(target)) {
        dirty = true;
      } else {
        for (const removed of removedNodes) if (removed.contains(editor)) moved = true;
      }
    }
    if (moved) observe();
    if (dirty) paint();
  });
  function observe() {
    observer.disconnect();
    observer.observe(editor, {
      childList: true,
      characterData: true,
      subtree: true,
      attributeFilter: ["data-token-source", "data-prompt-editor", "contenteditable"],
    });
    // Watch only direct children along the path to the root to catch unmounts and moves.
    for (let parent = editor.parentElement; parent; parent = parent.parentElement) {
      observer.observe(parent, {
        childList: true,
        attributeFilter: parent.matches?.(ROOT) ? ["data-testid"] : undefined,
      });
    }
  }
  observe();
  paint();
  return stop;
}
