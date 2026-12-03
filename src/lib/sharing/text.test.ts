import assert from "node:assert/strict";
import test from "node:test";
import { shareText } from "./text.ts";
const message = { title: "Lista", text: "Lista\n• *Pan* _integral_ ~ayer~" };
test("native share called synchronously before returning, with title/text and no url", async () => {
  const calls: unknown[] = [];
  const pending = shareText(message, { share: data => { calls.push(data); return Promise.resolve(); } });
  assert.deepEqual(calls, [message]);
  assert.equal(await pending, "shared");
});
test("plain AbortError cancellation is silent and never copies", async () => {
  assert.equal(await shareText(message, { share: () => Promise.reject({ name: "AbortError" }), clipboard: { writeText: async () => { assert.fail("must not copy"); } } }), "cancelled");
});
test("missing share copies full literal text", async () => {
  const texts: string[] = [];
  assert.equal(await shareText(message, { clipboard: { writeText: async text => { texts.push(text); } } }), "copied");
  assert.deepEqual(texts, [message.text]);
});
test("non-cancellation error copies, including synchronous native failure", async () => {
  let copies = 0;
  for (const share of [() => Promise.reject({ name: "NotAllowedError" }), () => { throw new Error("failed"); }]) {
    assert.equal(await shareText(message, { share, clipboard: { writeText: async () => { copies++; } } }), "copied");
  }
  assert.equal(copies, 2);
});
test("rejected clipboard falls back to selectable text", async () => {
  assert.equal(await shareText(message, { clipboard: { writeText: () => Promise.reject(new Error("denied")) } }), "manual");
});
test("missing clipboard falls back to selectable text", async () => {
  assert.equal(await shareText(message, {}), "manual");
});
