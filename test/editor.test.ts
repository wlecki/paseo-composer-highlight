import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { fakePage } from "./dom.ts";

const { highlightComposer } = await import("../client/web.ts");

const ROOT = '[data-testid="message-input-root"]';
const EDITOR = `${ROOT} [data-prompt-editor]`;

afterEach(() => {
  for (const name of ["MutationObserver", "StaticRange"]) Reflect.deleteProperty(globalThis, name);
});

class Node {
  nodeName: string;
  nodeValue: string | null = null;
  parentElement: Node | null = null;
  childNodes: Node[] = [];
  isConnected = true;
  source?: string;

  constructor(name: string, ...children: Node[]) {
    this.nodeName = name;
    this.replace(...children);
  }
  replace(...children: Node[]) {
    this.childNodes = children;
    for (const child of children) child.parentElement = this;
  }
  contains(node: Node | null): boolean {
    return node === this || (node !== null && this.contains(node.parentElement));
  }
  getAttribute(name: string) {
    return name === "data-token-source" ? this.source ?? null : null;
  }
  matches(selector: string): boolean {
    if (selector === EDITOR) return this.nodeName === "EDITOR" && this.parentElement?.matches(ROOT) === true;
    if (selector === ROOT) return this.nodeName === "ROOT";
    return this.nodeName === "WIDGET" && selector.includes(".ProseMirror-widget");
  }
}

const text = (nodeValue: string) => Object.assign(new Node("#text"), { nodeValue });
const line = (...nodes: Node[]) => new Node("P", ...nodes);
const pill = (source: string, label: string) => Object.assign(new Node("SPAN", text(label)), { source });

type Options = { subtree?: boolean; characterData?: boolean; childList: boolean; attributeFilter?: string[] };
type Range = { startContainer: Node; endContainer: Node; startOffset: number; endOffset: number };
type Callback = (records: { target: Node; removedNodes: Node[] }[]) => void;

function setup(...mounted: Node[]) {
  const page = fakePage();
  const observers = new Set<Observer>();
  let created = 0;
  class Observer {
    targets = new Map<Node, Options>();
    callback: Callback;
    constructor(callback: Callback) {
      this.callback = callback;
    }
    observe(target: Node, options: Options) {
      if (options.subtree) assert.ok(target.matches(EDITOR));
      this.targets.set(target, options);
      observers.add(this);
    }
    disconnect() {
      this.targets.clear();
      observers.delete(this);
    }
  }
  function change(target: Node, kind = "childList", removedNodes: Node[] = []) {
    for (const observer of [...observers]) {
      for (const [node, options] of observer.targets) {
        if (target !== node && !(options.subtree && node.contains(target))) continue;
        const observed = kind === "characterData" || kind === "childList"
          ? options[kind]
          : options.attributeFilter?.includes(kind);
        if (observed) {
          observer.callback([{ target, removedNodes }]);
          break;
        }
      }
    }
  }
  Object.assign(page.document, {
    querySelectorAll: (selector: string) => mounted.filter((node) => node.matches(selector)),
  });
  Object.assign(globalThis, {
    HTMLTextAreaElement: class {},
    MutationObserver: Observer,
    StaticRange: class {
      constructor(init: Range) {
        assert.equal(init.startContainer, init.endContainer);
        assert.equal(init.startContainer.nodeName, "#text");
        assert.ok(init.startOffset >= 0 && init.endOffset <= init.startContainer.nodeValue!.length);
        Object.assign(this, init);
        created++;
      }
    },
  });
  const registry = page.registry as unknown as Map<string, Set<Range>>;
  const read = () => {
    const out: string[] = [];
    for (const [name, ranges] of registry) {
      const style = name.replace(/^composer-highlight-[a-z0-9]+-/, "");
      for (const { startContainer, startOffset, endOffset } of ranges) {
        out.push(`${style}:${startContainer.nodeValue!.slice(startOffset, endOffset)}`);
      }
    }
    return out.sort();
  };
  return { ...page, change, observers, read, created: () => created };
}

test("maps UTF-16 offsets across text nodes and paragraphs without painting pills or placeholders", () => {
  const editor = new Node("EDITOR",
    line(pill("/review", "Review"), text(" 😃 `a"), new Node("SPAN", text("β`"))),
    line(new Node("BR")),
    line(text("> see `x "), pill('@"source/🧪/index.ts"', "index.ts"), text(" y`")),
    line(text("~~~ts")),
    line(text("one"), new Node("WIDGET", text("placeholder"))),
    line(new Node("BR")),
    line(text("two"), new Node("IMG"), new Node("BR")),
    line(text("~~~")),
  );
  new Node("ROOT", editor);
  const page = setup(editor);
  const stop = highlightComposer();
  assert.deepEqual(page.read(), [
    "block:one", "block:two", "code: y", "code:a", "code:x ", "code:β",
    "marker:`", "marker:`", "marker:`", "marker:`", "marker:~~~", "marker:~~~ts",
    "quote-marker:>", "quote: see `x ", "quote: y`",
  ]);
  const css = [...page.styles][0]!.textContent!;
  for (const [name] of page.registry) assert.ok(css.includes(`${EDITOR} ::highlight(${name})`));
  stop();
});

test("discovers only message editors and repaints DOM edits, history, identical replacements and clearing", () => {
  const other = new Node("EDITOR", line(text("`other`")));
  const page = setup(other);
  const stop = highlightComposer();
  page.fire("input", other);
  page.fire("animationstart", other);
  assert.equal(page.observers.size, 0);
  const initial = text("`old`");
  const editor = new Node("EDITOR", line(initial));
  const root = new Node("ROOT", editor);
  page.fire("animationstart", editor);
  page.fire("selectionchange", editor);
  page.fire("input", editor);
  page.change(root);
  assert.equal(page.created(), 3);
  initial.nodeValue = "`typed`";
  page.change(initial, "characterData");
  assert.deepEqual(page.read(), ["code:typed", "marker:`", "marker:`"]);
  editor.replace(line(text("`typed`")));
  page.change(editor);
  initial.nodeValue = "";
  assert.deepEqual(page.read(), ["code:typed", "marker:`", "marker:`"]);
  editor.replace(line(text("> history")));
  page.change(editor);
  assert.deepEqual(page.read(), ["quote-marker:>", "quote: history"]);
  editor.replace(line(new Node("BR")));
  page.change(editor);
  assert.equal(page.registered(), 0);
  root.nodeName = "DIV";
  page.change(root, "data-testid");
  assert.equal(page.observers.size, 0);
  stop();
});

test("two hosts survive reload and release the editor when its new parent unmounts", () => {
  const editor = new Node("EDITOR", line(text("`a`")));
  const root = new Node("ROOT", editor);
  const parent = new Node("DIV", root);
  const page = setup(editor);
  const first = highlightComposer();
  const second = highlightComposer();
  assert.equal(page.registered(), 6);
  first();
  assert.equal(page.observers.size, 1);
  assert.equal(page.registered(), 3);
  const replacement = new Node("DIV", root);
  page.change(parent, "childList", [root]);
  editor.isConnected = false;
  page.change(replacement, "childList", [root]);
  assert.equal(page.observers.size, 0);
  assert.equal(page.registered(), 0);
  second();
  assert.equal(page.listenerCount(), 0);
  assert.equal(page.styles.size, 0);
  assert.equal(page.registry.size, 0);
});

test("caps source length, line walks and actual ranges after splitting segments across nodes", () => {
  const token = pill('@"file"', "file");
  const editor = new Node("EDITOR", line(token, text(" `x`")));
  new Node("ROOT", editor);
  const page = setup(editor);
  const stop = highlightComposer();
  assert.equal(page.registered(), 3);
  token.source = '@"' + "x".repeat(50_000) + '"';
  page.change(token, "data-token-source");
  assert.equal(page.registered(), 0);
  editor.replace(...Array.from({ length: 1_001 }, () => line(new Node("BR"))), line(text("`x` ".repeat(1_000))));
  page.change(editor);
  assert.equal(page.registered(), 0);
  const parts = Array.from({ length: 3_000 }, () => text("a"));
  editor.replace(line(text(">"), ...parts));
  page.change(editor);
  assert.equal(page.created(), 3);
  editor.replace(line(text(">"), ...parts.slice(1)));
  page.change(editor);
  assert.equal(page.registered(), 3_000);
  stop();
  assert.equal(page.observers.size, 0);
});
