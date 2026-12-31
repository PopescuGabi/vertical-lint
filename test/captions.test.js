import assert from "node:assert/strict";
import { test } from "node:test";
import { countCharacters, groupWords, lintCaptions } from "../src/index.js";

const word = (text, startMs, endMs) => ({ text, startMs, endMs });
const cues = (...items) => ({ kind: "cues", items });
const rules = (result) => result.issues.map((i) => i.rule);

test("counts what a viewer sees as one character", () => {
  assert.equal(countCharacters("  two\nlines "), 9);
  assert.equal(countCharacters("s\u0326i 👩‍👩‍👧"), 4); // decomposed "ș" and a family emoji
});

test("breaks pages at punctuation and at the word limit", () => {
  const words = ["One,", "two", "three", "four", "five"].map((t, i) => word(` ${t}`, i * 100, i * 100 + 100));
  assert.deepEqual(groupWords(words).map((p) => p.text), ["One,", "two three four", "five"]);
});

test("does not end a page on a word that belongs to the next one", () => {
  const words = ["go", "to", "the", "gym"].map((t, i) => word(t, i * 100, i * 100 + 100));
  assert.deepEqual(groupWords(words, { lang: "en" }).map((p) => p.text), ["go to the gym"]);
  const ro = ["Mergem", "mâine", "la", "sală"].map((t, i) => word(t, i * 100, i * 100 + 100));
  assert.deepEqual(groupWords(ro, { lang: "ro" }).map((p) => p.text), ["Mergem mâine la sală"]);
  assert.throws(() => groupWords(words, { lang: "xx" }), /Unknown language/);
});

test("accepts captions exactly at both limits", () => {
  assert.deepEqual(lintCaptions(cues(word("a".repeat(17), 0, 1000), word("abc", 1000, 1400))).issues, []);
});

test("warns about captions that are too fast or too short", () => {
  const result = lintCaptions(cues(word("a".repeat(18), 0, 1000), word("ab", 1000, 1399)));
  assert.deepEqual(rules(result), ["reading-speed", "min-duration"]);
  assert.match(result.issues[0].message, /18\.0 characters\/s \(limit 17\)/);
});

test("holds a grouped page after its last word, but never into the next page", () => {
  const { pages } = lintCaptions({ kind: "words", items: [word("One.", 0, 500), word("Two.", 600, 900)] });
  assert.deepEqual(pages.map((p) => [p.startMs, p.endMs]), [[0, 600], [600, 1250]]);
});

test("reports overlaps, ignoring tiny ones", () => {
  assert.deepEqual(rules(lintCaptions(cues(word("abc", 0, 1050), word("abc", 1000, 2000)))), []);
  assert.deepEqual(rules(lintCaptions(cues(word("abc", 0, 1200), word("abc", 1000, 2000)))), ["overlap"]);
});

test("reports broken timing as errors and stops there", () => {
  for (const items of [
    [word("a", 500, 400)],
    [word("a", -10, 400)],
    [word("a", 500, 500)],
    [word("a", 1000, 2000), word("b", 0, 900)],
  ]) {
    const { issues, pages } = lintCaptions(cues(...items));
    assert.deepEqual(issues.map((i) => [i.rule, i.severity]), [["invalid-timing", "error"]]);
    assert.deepEqual(pages, []);
  }
});

test("allows the zero-length words transcribers produce", () => {
  const { issues } = lintCaptions({ kind: "words", items: [word("a", 0, 0), word("cat", 0, 800)] });
  assert.deepEqual(issues, []);
});

test("does not change its input", () => {
  const input = { kind: "words", items: [word("One.", 0, 500), word("Two.", 600, 900)] };
  const before = structuredClone(input);
  lintCaptions(input);
  assert.deepEqual(input, before);
});
