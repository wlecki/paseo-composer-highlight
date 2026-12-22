import { registerHooks } from "node:module";

// client/web.ts imports `react-native` and `./parse` without an extension, which is what Paseo's bundler expects.
// Node needs both pointed at real files.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "react-native") {
      return { url: new URL("./react-native.ts", import.meta.url).href, shortCircuit: true };
    }
    const fromPlugin = context.parentURL?.includes("/client/");
    if (fromPlugin && specifier.startsWith(".") && !/\.\w+$/.test(specifier)) {
      return nextResolve(`${specifier}.ts`, context);
    }
    return nextResolve(specifier, context);
  },
});

export const COMPOSER = "textarea[data-composer-input]";

type Listener = (event: { target: unknown }) => void;

class FakeRange {
  collapsed = false;
  start: number;
  end: number;
  box: FakeTextArea;

  constructor(box: FakeTextArea, start: number, end: number) {
    this.box = box;
    this.start = start;
    this.end = end;
  }

  disconnect() {
    this.box.ranges.delete(this);
  }
}

class FakeHighlight extends Set<FakeRange> {
  priority = 0;
}

/**
 * A textarea that acts as Chromium 152 was measured to act:
 * - setting `value` to other text collapses every range and fires nothing here (tests fire the event, if any),
 * - setting `value` to the same text changes nothing,
 * - typing keeps the ranges alive.
 *
 * It's simpler than the browser: ranges don't move while you type (the plugin rebuilds them on each key anyway),
 * there's no caret, and listeners don't care about the capture flag.
 */
export class FakeTextArea {
  isConnected = true;
  /** Ranges that were created and not disconnected yet. */
  ranges = new Set<FakeRange>();
  created = 0;
  /** How often `value` was set. The plugin must never set it. */
  writes = 0;
  selector = COMPOSER;
  #value = "";

  get value() {
    return this.#value;
  }

  set value(next: string) {
    this.writes++;
    if (next === this.#value) return;
    this.#value = next;
    this.collapse();
  }

  matches(selector: string) {
    return selector === this.selector;
  }

  createValueRange(start: number, end: number) {
    const range = new FakeRange(this, start, end);
    this.ranges.add(range);
    this.created++;
    return range;
  }

  /** The user edits the text. The browser moves the ranges along, it doesn't collapse them. */
  edit(text: string) {
    this.#value = text;
  }

  /** What moving the box to another parent does. */
  collapse() {
    for (const range of this.ranges) range.collapsed = true;
  }
}

/** Puts a fake page in the globals that client/web.ts reads. Call it at the start of each test. */
export function fakePage() {
  const listeners = new Map<string, Set<Listener>>();
  const styles = new Set<{ textContent: string | null }>();
  const registry = new Map<string, FakeHighlight>();
  const document = {
    head: {
      appendChild: (el: { textContent: string | null }) => void styles.add(el),
    },
    createElement() {
      const el = { textContent: null as string | null, remove: () => void styles.delete(el) };
      return el;
    },
    addEventListener(type: string, listener: Listener) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(listener);
    },
    removeEventListener(type: string, listener: Listener) {
      listeners.get(type)?.delete(listener);
    },
  };
  Object.assign(globalThis, {
    document,
    CSS: { highlights: registry },
    Highlight: FakeHighlight,
    HTMLTextAreaElement: FakeTextArea,
  });

  const fire = (type: string, target: unknown = document) => {
    for (const listener of [...(listeners.get(type) ?? [])]) listener({ target });
  };
  return {
    document,
    registry,
    styles,
    fire,
    listenerCount: () => [...listeners.values()].reduce((count, set) => count + set.size, 0),
    /** A message box that just showed up with this draft. The browser reports it through the empty animation. */
    box(text = "") {
      const box = new FakeTextArea();
      box.edit(text);
      fire("animationstart", box);
      return box;
    },
    /** The user types: the text changes and `input` fires. */
    type(box: FakeTextArea, text: string) {
      box.edit(text);
      fire("input", box);
    },
    /** What the box shows: its live ranges in the registry, as readable text like "code:npm test". */
    read(box: FakeTextArea) {
      const out: string[] = [];
      for (const [name, highlight] of registry) {
        const style = name.replace(/^composer-highlight-[a-z0-9]+-/, "");
        for (const range of highlight) {
          if (range.box === box && !range.collapsed) out.push(`${style}:${box.value.slice(range.start, range.end)}`);
        }
      }
      return out.sort();
    },
    /** Ranges in the registry, for all boxes. */
    registered: () => [...registry.values()].reduce((count, highlight) => count + highlight.size, 0),
  };
}
