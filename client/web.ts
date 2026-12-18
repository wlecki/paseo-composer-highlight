import { Platform } from "react-native";
import { findCode, type Style } from "./parse";

// The plugin compiles without lib.dom (it also loads on iOS and Android), so the DOM it uses is declared here.
type ValueRange = { collapsed: boolean; disconnect(): void };
type Input = {
  value: string;
  isConnected: boolean;
  matches?(selector: string): boolean;
  createValueRange(start: number, end: number): ValueRange;
};
type Ranges = { priority: number; add(range: ValueRange): void; delete(range: ValueRange): void };
type StyleEl = { textContent: string | null; remove(): void };

declare const document: {
  head: { appendChild(el: StyleEl): void };
  createElement(tag: "style"): StyleEl;
  addEventListener(type: string, listener: (event: { target: unknown }) => void, capture: boolean): void;
  removeEventListener(type: string, listener: (event: { target: unknown }) => void, capture: boolean): void;
};
declare const HTMLTextAreaElement: { prototype: object };
declare const Highlight: new () => Ranges;
declare const CSS: { highlights?: { set(name: string, ranges: Ranges): void; delete(name: string): void } };

// Paseo's own marker on the message box. It's not a documented plugin API.
const COMPOSER = "textarea[data-composer-input]";
// Drafts over these limits stay plain. The browser updates every range on each key, so thousands of them slow typing.
const MAX_LENGTH = 50_000;
const MAX_RANGES = 3_000;

// Only colors that theme plugins can set. Paseo's syntax colors come from a separate setting and can clash with the
// theme. An accent alone can be too faint to read, so it's mixed with the text color.
const CODE = "color: color-mix(in srgb, var(--colors-accent), var(--colors-foreground));";
const MARKER = "color: color-mix(in srgb, var(--colors-foreground) 60%, transparent);";
const BACKGROUND = "background-color: color-mix(in srgb, var(--colors-surface2), var(--colors-foreground) 6%);";
// Quotes get muted text and no background, so they don't look like code.
const QUOTE = "color: color-mix(in srgb, var(--colors-foreground) 72%, transparent);";
// The empty animation changes nothing. It makes the browser report each message box that appears on screen.
const styles = (name: string) => `
@keyframes ${name} { from {} }
${COMPOSER} { animation: ${name} 1ms; }
${COMPOSER}::highlight(${name}-code) { ${CODE} ${BACKGROUND} }
${COMPOSER}::highlight(${name}-marker) { ${MARKER} ${BACKGROUND} }
${COMPOSER}::highlight(${name}-block) { ${BACKGROUND} }
${COMPOSER}::highlight(${name}-quote) { ${QUOTE} }
${COMPOSER}::highlight(${name}-quote-marker) { ${MARKER} }
`;

/**
 * Colors code in Paseo's message boxes with CSS highlights. The text and the box itself stay untouched.
 * Does nothing where the browser can't highlight inside a textarea. Returns cleanup.
 */
export function highlightComposer(): () => void {
  if (Platform.OS !== "web" || typeof HTMLTextAreaElement === "undefined") return () => {};
  const registry = CSS.highlights;
  if (!registry || !("createValueRange" in HTMLTextAreaElement.prototype)) return () => {};

  // Each connected host runs its own copy of the plugin in the same page. With its own names, a copy can stop
  // without taking the others' highlights away.
  const name = `composer-highlight-${Math.random().toString(36).slice(2)}`;
  const highlights: Record<Style, Ranges> = {
    code: new Highlight(),
    marker: new Highlight(),
    block: new Highlight(),
    quote: new Highlight(),
    "quote-marker": new Highlight(),
  };
  // Code in a quote overlaps the quote. The higher priority keeps the code style on top.
  highlights.code.priority = highlights.marker.priority = 1;
  for (const [style, ranges] of Object.entries(highlights)) registry.set(`${name}-${style}`, ranges);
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
    // Replacing the whole text collapses the ranges, even when the new text is the same.
    if (last?.text === text && !last.ranges[0]?.[1].collapsed) return;
    clear(input);
    const segments = text.length > MAX_LENGTH ? [] : findCode(text);
    const ranges = (segments.length > MAX_RANGES ? [] : segments).map(([style, start, end]): [Style, ValueRange] => {
      const range = input.createValueRange(start, end);
      highlights[style].add(range);
      return [style, range];
    });
    painted.set(input, { text, ranges });
  };
  const onEvent = ({ target }: { target: unknown }) => {
    const input = target as Input;
    if (!input.matches?.(COMPOSER)) return;
    for (const known of painted.keys()) if (!known.isConnected) clear(known);
    paint(input);
  };

  // Paseo also sets the text from code (send, history, drafts). That fires selectionchange, not input. If the caret
  // ends up at the same offset nothing fires, and the new text stays plain until the next key or click.
  const events = ["input", "selectionchange", "animationstart"];
  for (const type of events) document.addEventListener(type, onEvent, true);
  const style = document.createElement("style");
  style.textContent = styles(name);
  document.head.appendChild(style);
  return () => {
    for (const type of events) document.removeEventListener(type, onEvent, true);
    for (const input of painted.keys()) clear(input);
    for (const style of Object.keys(highlights)) registry.delete(`${name}-${style}`);
    style.remove();
  };
}
