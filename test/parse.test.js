import assert from "node:assert/strict";
import { test } from "node:test";
import { parseCaptions } from "../src/index.js";

test("reads SRT with a BOM, Windows line endings and styling tags", () => {
  const { kind, items } = parseCaptions("\uFEFF1\r\n00:00:01,500 --> 00:00:02,000\r\n{\\an8}<i>Hello</i>\r\nyou\r\n\r\n2\r\n01:00:00,000 --> 01:00:01,000\r\nBye\r\n");
  assert.equal(kind, "cues");
  assert.deepEqual(items, [
    { text: "Hello\nyou", startMs: 1500, endMs: 2000 },
    { text: "Bye", startMs: 3_600_000, endMs: 3_601_000 },
  ]);
});

test("reads WebVTT with notes, cue settings, entities and no hours", () => {
  const { items } = parseCaptions("WEBVTT\n\nNOTE a --> b\n\nintro\n00:01.000 --> 00:02.250 align:center line:80%\n<v Ana>Fish &amp; <00:01.500>chips\n");
  assert.deepEqual(items, [{ text: "Fish & chips", startMs: 1000, endMs: 2250 }]);
});

test("keeps comparison signs that are not tags", () => {
  const { items } = parseCaptions("1\n00:00:00,000 --> 00:00:01,000\n2 < 3 and 5 > 4\n");
  assert.equal(items[0].text, "2 < 3 and 5 > 4");
});

test("tells word-level and phrase-level Remotion captions apart", () => {
  const caption = (text, startMs) => ({ text, startMs, endMs: startMs + 500 });
  assert.equal(parseCaptions(JSON.stringify([caption(" one", 0), caption(" two", 500)])).kind, "words");
  assert.equal(parseCaptions(JSON.stringify([caption("one two", 0), caption("three four", 500)])).kind, "cues");
});

test("reads pages from createTikTokStyleCaptions, even single-word ones", () => {
  const page = { text: "Hello", startMs: 100, durationMs: 400, tokens: [{ text: "Hello", fromMs: 100, toMs: 500 }] };
  assert.deepEqual(parseCaptions(JSON.stringify({ pages: [page] })), {
    kind: "cues",
    items: [{ text: "Hello", startMs: 100, endMs: 500 }],
  });
});

test("explains what is wrong with unreadable input", () => {
  assert.throws(() => parseCaptions("just some text"), /No captions found/);
  assert.throws(() => parseCaptions("[]"), /No captions found/);
  assert.throws(() => parseCaptions("[{"), /Invalid JSON/);
  assert.throws(() => parseCaptions('{"a":1}'), /Expected an array/);
  assert.throws(() => parseCaptions('[{"text":"a"}]'), /Caption 1 needs/);
  assert.throws(() => parseCaptions('[{"text":"a","startMs":0}]'), /Caption 1 needs a number "endMs"/);
  assert.throws(() => parseCaptions("1\n00:00 --> 00:01\nHi"), /Cannot read the cue timing/);
});
