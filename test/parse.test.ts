import assert from "node:assert/strict";
import { test } from "node:test";
import { findCode } from "../client/parse.ts";

/** Shows segments as readable text, e.g. ["code:foo"]. */
const read = (text: string) => findCode(text).map(([style, start, end]) => `${style}:${text.slice(start, end)}`);

test("finds inline code and its backticks", () => {
  assert.deepEqual(read("run `npm test` now"), ["marker:`", "code:npm test", "marker:`"]);
  assert.deepEqual(read("`a` and `b`").filter((s) => s.startsWith("code")), ["code:a", "code:b"]);
});

test("matches backticks by count", () => {
  assert.deepEqual(read("``a ` b``"), ["marker:``", "code:a ` b", "marker:``"]);
  assert.deepEqual(read("```one line```"), ["marker:```", "code:one line", "marker:```"]);
});

test("ignores unmatched backticks", () => {
  assert.deepEqual(read("it`s fine"), []);
  assert.deepEqual(read("a ` b `` c `d`"), ["marker:`", "code: b `` c ", "marker:`"]);
  assert.deepEqual(read("one ` here\nand ` there"), []);
});

test("respects escaped backticks", () => {
  assert.deepEqual(read("\\`not code\\`"), []);
  assert.deepEqual(read("\\\\`code`"), ["marker:`", "code:code", "marker:`"]);
  assert.deepEqual(read("`ends with \\`"), ["marker:`", "code:ends with \\", "marker:`"]);
});

test("finds fenced blocks", () => {
  assert.deepEqual(read("hi\n```ts\nconst a = `x`;\n\nb\n```\n`c`"), [
    "marker:```ts",
    "block:const a = `x`;\n\nb",
    "marker:```",
    "marker:`",
    "code:c",
    "marker:`",
  ]);
  assert.deepEqual(read("~~~\na\n~~~"), ["marker:~~~", "block:a", "marker:~~~"]);
  assert.deepEqual(read("```\n```"), ["marker:```", "marker:```"]);
});

test("styles a fence that isn't closed yet", () => {
  assert.deepEqual(read("```"), ["marker:```"]);
  assert.deepEqual(read("```js\na\nb"), ["marker:```js", "block:a\nb"]);
});

test("closes a fence only with a matching line", () => {
  assert.deepEqual(read("````\n```\n~~~~\n```` x\n`````"), ["marker:````", "block:```\n~~~~\n```` x", "marker:`````"]);
});

test("finds fences indented in a list", () => {
  assert.deepEqual(read("- item\n    ```sh\n    ls\n    ```"), ["marker:```sh", "block:    ls", "marker:```"]);
});

test("stays fast on one long line full of code", () => {
  const started = performance.now();
  assert.equal(findCode("`a` ".repeat(50_000)).length, 150_000);
  assert.ok(performance.now() - started < 500);
});
