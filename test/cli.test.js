import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const bin = fileURLToPath(new URL("../bin/vertical-lint.js", import.meta.url));
const fixture = (name) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
const cli = (...args) => spawnSync(process.execPath, [bin, ...args], { encoding: "utf8" });

test("passes a good file", () => {
  const { status, stdout } = cli(fixture("good.srt"));
  assert.equal(status, 0);
  assert.match(stdout, /Checked 2 captions: 0 errors, 0 warnings/);
});

test("warnings only fail with --strict", () => {
  const relaxed = cli(fixture("words.json"));
  assert.equal(relaxed.status, 0);
  assert.match(relaxed.stdout, /0:03\.00 +warning +reading-speed .*"Extraordinarily complicated vocabulary\."/);
  assert.equal(cli(fixture("words.json"), "--strict").status, 1);
});

test("a box outside the safe zone fails and gets a suggestion", () => {
  const { status, stdout } = cli("--box", "80,1500,860,150", "--platform", "instagram");
  assert.equal(status, 1);
  assert.match(stdout, /402 px past the bottom margin/);
  assert.match(stdout, /Safe on every chosen platform: x 65, y 269, width 950, height 979/);
  assert.match(stdout, /Checked 1 box: 1 error, 0 warnings/);
});

test("prints JSON for other tools", () => {
  const { stdout } = cli(fixture("words.json"), "--box", "200,500,400,100", "--format", "json");
  const report = JSON.parse(stdout);
  assert.deepEqual([report.boxes, report.errors, report.warnings], [1, 0, 1]);
  assert.equal(report.issues[0].rule, "reading-speed");
});

test("lists the shared safe area and marks unofficial numbers", () => {
  const { status, stdout } = cli("zones");
  assert.equal(status, 0);
  assert.match(stdout, /x 120 +y 288 +width 660 +height 960/);
  assert.match(stdout, /TikTok: .*\(unofficial\)/);
});

test("exits with 2 and one clear line when it cannot run", () => {
  for (const [args, message] of [
    [[], /Nothing to check/],
    [["missing.srt"], /missing\.srt: file not found/],
    [[fixture("good.srt"), "--max-cps", "fast"], /--max-cps needs a number/],
    [[fixture("good.srt"), "--max-words", "2.5"], /whole number/],
    [["--box", "1,2,3"], /--box needs x,y,width,height/],
    [["zones", "--platform", "nope"], /Unknown platform/],
    [["--nope"], /nope/],
  ]) {
    const { status, stderr, stdout } = cli(...args);
    assert.equal(status, 2, args.join(" "));
    assert.match(stderr, message);
    assert.equal(stdout, "");
  }
});

test("prints exact times and never a speed that looks equal to the limit", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "vertical-lint-"));
  t.after(() => rmSync(dir, { recursive: true }));
  const file = join(dir, "times.json");
  const caption = (startMs, durationMs, text) => ({ text, startMs, endMs: startMs + durationMs });
  writeFileSync(file, JSON.stringify([caption(34160, 100, "too short"), caption(83000, 998, "seventeen letters")]));
  const { stdout } = cli(file);
  assert.match(stdout, /0:34\.16 /);
  assert.match(stdout, /1:23\.00 .*17\.1 characters\/s \(limit 17\)/);
});
