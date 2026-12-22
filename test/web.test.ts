import assert from "node:assert/strict";
import { test } from "node:test";
import { COMPOSER, FakeTextArea, fakePage } from "./dom.ts";
import { findCode } from "../client/parse.ts";
import { Platform } from "./react-native.ts";

// Loaded after dom.ts, which tells Node how to resolve the plugin's imports.
const { highlightComposer } = await import("../client/web.ts");

const MAX_LENGTH = 50_000;
const MAX_RANGES = 3_000;
const MAX_WALK = 6_000_000;

/** A draft with one piece of inline code (3 ranges) and exactly `length` characters. */
const ofLength = (length: number) => "`a` ".padEnd(length, "x");
/** A draft that gives exactly `count` ranges: 3 for each `a`, 1 for each bare `>` line. */
const withRanges = (count: number) => ">\n".repeat(count % 3) + "`a` ".repeat(Math.floor(count / 3));
/** Empty lines, then 1,000 pieces of inline code: 3,000 ranges whose ends each sit below `lines` line breaks. */
const belowLines = (lines: number) => "\n".repeat(lines) + "`a` ".repeat(1_000);

test("styles a message box when it shows up and while you type", () => {
  const page = fakePage();
  const stop = highlightComposer();
  const box = page.box("run `npm test`");
  assert.deepEqual(page.read(box), ["code:npm test", "marker:`", "marker:`"]);

  page.type(box, "> see `a`\n```\nb\n```");
  assert.deepEqual(page.read(box), [
    "block:b",
    "code:a",
    "marker:`",
    "marker:`",
    "marker:```",
    "marker:```",
    "quote-marker:>",
    "quote: see `a`",
  ]);
  stop();
});

test("puts code above the quote it sits in", () => {
  const page = fakePage();
  const stop = highlightComposer();
  const priority = (style: string) =>
    [...page.registry].find(([name]) => name.endsWith(`-${style}`))![1].priority;
  assert.equal(page.registry.size, 5);
  assert.deepEqual(
    ["code", "marker", "block", "quote", "quote-marker"].map(priority),
    [1, 1, 0, 0, 0],
  );
  const [{ textContent: css }] = [...page.styles];
  for (const [name] of page.registry) assert.ok(css!.includes(`${COMPOSER}::highlight(${name})`));
  stop();
});

test("leaves other inputs alone", () => {
  const page = fakePage();
  const stop = highlightComposer();
  const other = new FakeTextArea();
  other.selector = "textarea";
  other.edit("some `code`");
  page.fire("input", other);
  page.fire("selectionchange", other);
  page.fire("animationstart", other);
  assert.equal(other.created, 0);
  assert.equal(page.registered(), 0);
  stop();
});

test("styles drafts up to 50,000 characters", () => {
  const page = fakePage();
  const stop = highlightComposer();
  for (const [length, ranges] of [
    [MAX_LENGTH - 1, 3],
    [MAX_LENGTH, 3],
    [MAX_LENGTH + 1, 0],
  ]) {
    const text = ofLength(length!);
    assert.equal(text.length, length);
    const box = page.box(text);
    assert.equal(box.ranges.size, ranges, `${length} characters`);
  }
  stop();
});

test("styles drafts up to 3,000 ranges", () => {
  const page = fakePage();
  const stop = highlightComposer();
  for (const [count, ranges] of [
    [MAX_RANGES - 1, MAX_RANGES - 1],
    [MAX_RANGES, MAX_RANGES],
    [MAX_RANGES + 1, 0],
  ]) {
    const text = withRanges(count!);
    assert.equal(findCode(text).length, count);
    const box = page.box(text);
    assert.equal(box.ranges.size, ranges, `${count} ranges`);
    assert.equal(box.created, ranges, `${count} ranges`);
  }
  stop();
});

test("styles code below up to 6 million line breaks walked", () => {
  const page = fakePage();
  const stop = highlightComposer();
  // 3,000 ranges, 2 ends each, below 1,000 line breaks: exactly 6 million.
  assert.equal(3_000 * 2 * 1_000, MAX_WALK);
  for (const [lines, ranges] of [
    [999, MAX_RANGES],
    [1_000, MAX_RANGES],
    [1_001, 0],
  ]) {
    const text = belowLines(lines!);
    assert.equal(findCode(text).length, MAX_RANGES);
    const box = page.box(text);
    assert.equal(box.created, ranges, `${lines} lines`);
  }
  // The same code above the empty lines walks past nothing.
  assert.equal(page.box("`a` ".repeat(1_000) + "\n".repeat(1_001)).created, MAX_RANGES);
  stop();
});

test("clears the styling when a draft grows over a limit, and styles it again when it shrinks", () => {
  for (const [small, big] of [
    [ofLength(MAX_LENGTH), ofLength(MAX_LENGTH + 1)],
    [withRanges(MAX_RANGES), withRanges(MAX_RANGES + 1)],
    [belowLines(1_000), belowLines(1_001)],
  ]) {
    const page = fakePage();
    const stop = highlightComposer();
    const box = page.box(small);
    const styled = box.ranges.size;
    assert.ok(styled > 0);

    page.type(box, big!);
    assert.equal(box.ranges.size, 0);
    assert.equal(page.registered(), 0);
    // More keys in the big draft don't bring ranges back.
    page.type(box, `${big}y`);
    page.fire("selectionchange", box);
    assert.equal(box.ranges.size, 0);

    page.type(box, small!);
    assert.equal(box.ranges.size, styled);
    assert.equal(page.registered(), styled);
    stop();
  }
});

test("doesn't parse or keep ranges for a draft far over the limit", () => {
  const page = fakePage();
  const stop = highlightComposer();
  const box = page.box("`a` ".repeat(500_000));
  const started = performance.now();
  for (let i = 0; i < 200; i++) page.type(box, `${box.value}x`);
  assert.ok(performance.now() - started < 500);
  assert.equal(box.created, 0);
  stop();
});

test("doesn't pile up ranges while you type", () => {
  const page = fakePage();
  const stop = highlightComposer();
  const box = page.box(withRanges(MAX_RANGES));
  for (let i = 0; i < 100; i++) page.type(box, `${box.value}x`);
  assert.equal(box.created, MAX_RANGES * 101);
  assert.equal(box.ranges.size, MAX_RANGES);
  assert.equal(page.registered(), MAX_RANGES);
  stop();
});

test("builds no new ranges when the text didn't change", () => {
  const page = fakePage();
  const stop = highlightComposer();
  const box = page.box("run `npm test`");
  const before = [...box.ranges];
  page.fire("selectionchange", box);
  page.fire("input", box);
  page.fire("animationstart", box);
  // Paseo skips the write when a restored draft is the same text. If it does write, the browser changes nothing.
  box.value = "run `npm test`";
  page.fire("selectionchange", box);
  assert.equal(box.created, 3);
  assert.deepEqual([...box.ranges], before);
  stop();
});

test("styles text that Paseo sets from code", () => {
  const page = fakePage();
  const stop = highlightComposer();
  const box = page.box("run `npm test`");
  // A prompt from history, a restored draft, text from another plugin: the write fires selectionchange, not input.
  box.value = "now `npm run lint` and `npm run build`";
  page.fire("selectionchange", box);
  assert.deepEqual(page.read(box), [
    "code:npm run build",
    "code:npm run lint",
    "marker:`",
    "marker:`",
    "marker:`",
    "marker:`",
  ]);
  assert.equal(box.ranges.size, 6);

  // Sending clears the box.
  box.value = "";
  page.fire("selectionchange", box);
  assert.equal(box.ranges.size, 0);
  assert.equal(page.registered(), 0);
  stop();
});

test("styles the same text again when its ranges collapsed", () => {
  const page = fakePage();
  const stop = highlightComposer();
  const box = page.box("run `npm test`");
  // Moving the box to another parent does this. The box shows up again, so the animation reports it.
  box.collapse();
  page.fire("animationstart", box);
  assert.equal(box.ranges.size, 3);
  assert.ok([...box.ranges].every((range) => !range.collapsed));
  stop();
});

test("catches a write that fired nothing, on the next event from anywhere", () => {
  const page = fakePage();
  const stop = highlightComposer();
  const quiet = page.box("run `npm test`");
  const sent = page.box("ok `done`");

  // An unfocused box gets new text that ends where its caret was: the browser fires no event. The code moves too.
  quiet.value = "a `b` and `pnpm`";
  // Clearing a focused box fires nothing either.
  sent.value = "";
  assert.deepEqual(page.read(quiet), []);
  assert.deepEqual(page.read(sent), []);
  assert.equal(page.registered(), 6);

  // Exactly one event, from somewhere else.
  page.fire("selectionchange");
  assert.deepEqual(page.read(quiet), ["code:b", "code:pnpm", "marker:`", "marker:`", "marker:`", "marker:`"]);
  assert.equal(quiet.ranges.size, 6);
  assert.equal(sent.ranges.size, 0);
  assert.equal(page.registered(), 6);
  stop();
});

test("lets go of a box that left the page, on the next event from anywhere", () => {
  const page = fakePage();
  const stop = highlightComposer();
  const closed = page.box(withRanges(MAX_RANGES));
  const open = page.box("run `npm test`");
  closed.isConnected = false;
  closed.collapse();

  // Typing in a field that isn't a message box, like the search field.
  const search = new FakeTextArea();
  search.selector = "input";
  page.fire("input", search);
  assert.equal(closed.ranges.size, 0);
  assert.equal(open.ranges.size, 3);
  assert.equal(page.registered(), 3);

  // It's forgotten: even back in the page, an event from elsewhere doesn't touch it. Its own animation would.
  closed.isConnected = true;
  page.fire("selectionchange");
  assert.equal(closed.created, MAX_RANGES);
  assert.equal(closed.ranges.size, 0);
  stop();
});

test("lets go of a box that lost the marker", () => {
  const page = fakePage();
  const stop = highlightComposer();
  const box = page.box("run `npm test`");
  box.selector = "textarea";
  page.fire("selectionchange");
  assert.equal(box.ranges.size, 0);
  assert.equal(page.registered(), 0);

  page.type(box, "more `code`");
  assert.equal(box.created, 3);
  stop();
});

test("never changes the box", () => {
  const page = fakePage();
  const stop = highlightComposer();
  const box = page.box("run `npm test`");
  page.type(box, "> quote `a`\n```\nb");
  box.collapse();
  page.fire("animationstart", box);
  page.fire("selectionchange");
  stop();
  // The fake has no setSelectionRange either, so touching the caret would throw.
  assert.equal(box.writes, 0);
  assert.equal(box.value, "> quote `a`\n```\nb");
});

test("cleans up ranges made before the browser threw", () => {
  const page = fakePage();
  const stop = highlightComposer();
  const box = new FakeTextArea();
  box.edit("`a` `b`");
  const create = box.createValueRange.bind(box);
  box.createValueRange = (start, end) => {
    if (box.created === 4) throw new Error("no more ranges");
    return create(start, end);
  };
  assert.throws(() => page.fire("animationstart", box), /no more ranges/);
  assert.equal(box.ranges.size, 4);

  stop();
  assert.equal(box.ranges.size, 0);
  assert.equal(page.registry.size, 0);
});

test("cleanup removes the highlights, the style and the listeners", () => {
  const page = fakePage();
  const stop = highlightComposer();
  const boxes = [page.box(withRanges(MAX_RANGES)), page.box("run `npm test`"), page.box("> quote")];
  assert.equal(page.registry.size, 5);
  assert.equal(page.styles.size, 1);
  assert.equal(page.listenerCount(), 3);

  stop();
  assert.equal(page.registry.size, 0);
  assert.equal(page.styles.size, 0);
  assert.equal(page.listenerCount(), 0);
  for (const box of boxes) assert.equal(box.ranges.size, 0);

  const created = boxes.map((box) => box.created);
  page.type(boxes[1]!, "more `code`");
  assert.deepEqual(
    boxes.map((box) => box.created),
    created,
  );
});

test("copies for two hosts don't take each other's highlights away", () => {
  const page = fakePage();
  const stopFirst = highlightComposer();
  const stopSecond = highlightComposer();
  assert.equal(page.registry.size, 10);
  assert.equal(page.styles.size, 2);

  const box = page.box("run `npm test`");
  assert.equal(box.ranges.size, 6);

  stopFirst();
  assert.equal(page.registry.size, 5);
  assert.equal(page.styles.size, 1);
  assert.deepEqual(page.read(box), ["code:npm test", "marker:`", "marker:`"]);
  page.type(box, "run `npm test` and `npm run lint`");
  assert.deepEqual(page.read(box), ["code:npm run lint", "code:npm test", "marker:`", "marker:`", "marker:`", "marker:`"]);

  stopSecond();
  assert.equal(page.registry.size, 0);
  assert.equal(box.ranges.size, 0);
});

test("does nothing where a textarea can't be highlighted", () => {
  const untouched = (page: ReturnType<typeof fakePage>) => {
    const stop = highlightComposer();
    const box = page.box("run `npm test`");
    assert.equal(page.listenerCount(), 0);
    assert.equal(page.styles.size, 0);
    assert.equal(page.registry.size, 0);
    assert.equal(box.created, 0);
    stop();
  };

  // Firefox and Safari have CSS highlights, but no ranges inside a textarea. Older Chromium too.
  let page = fakePage();
  Object.assign(globalThis, { HTMLTextAreaElement: class {} });
  untouched(page);

  // A half-done browser: the name is there, but it isn't a function.
  page = fakePage();
  Object.assign(globalThis, { HTMLTextAreaElement: { prototype: { createValueRange: true } } });
  untouched(page);

  // Older browsers have no CSS highlights at all, or no CSS object.
  page = fakePage();
  Object.assign(globalThis, { CSS: {} });
  untouched(page);
  page = fakePage();
  delete (globalThis as Record<string, unknown>).CSS;
  untouched(page);

  // The registry is there, but no Highlight to put ranges in.
  page = fakePage();
  delete (globalThis as Record<string, unknown>).Highlight;
  untouched(page);

  // The iOS and Android apps. Even with a full DOM around, only the platform counts.
  for (const os of ["ios", "android"]) {
    page = fakePage();
    Platform.OS = os;
    try {
      untouched(page);
    } finally {
      Platform.OS = "web";
    }
  }

  // No DOM at all, like a server render. Nothing may be read from it.
  page = fakePage();
  for (const name of ["document", "CSS", "Highlight", "HTMLTextAreaElement"]) {
    delete (globalThis as Record<string, unknown>)[name];
  }
  highlightComposer()();
  Platform.OS = "ios";
  try {
    highlightComposer()();
  } finally {
    Platform.OS = "web";
  }
  assert.equal(page.listenerCount(), 0);
});
