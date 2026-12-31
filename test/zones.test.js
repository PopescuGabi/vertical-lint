import assert from "node:assert/strict";
import { test } from "node:test";
import { lintBoxes, PLATFORMS, safeArea } from "../src/index.js";

const all = Object.keys(PLATFORMS);

test("uses the published margins", () => {
  assert.deepEqual(safeArea(["instagram"]), { x: 65, y: 269, width: 950, height: 979 });
  assert.deepEqual(safeArea(["youtube"]), { x: 48, y: 288, width: 840, height: 960 });
});

test("the suggested area passes on every platform and size", () => {
  const sizes = [[1080, 1920], [720, 1280], [540, 960], [1440, 2560], [2160, 3840]];
  for (const platforms of [all, ...all.map((p) => [p])]) {
    for (const [width, height] of sizes) {
      const canvas = { width, height };
      const area = safeArea(platforms, canvas);
      assert.ok(area.width > 0 && area.height > 0);
      assert.deepEqual(lintBoxes([area], { platforms, canvas }), [], `${platforms} at ${width}x${height}`);
    }
  }
});

test("says which side is crossed and by how much", () => {
  const [issue, ...rest] = lintBoxes([{ x: 100, y: 1200, width: 700, height: 148 }], { platforms: ["youtube"] });
  assert.deepEqual(rest, []);
  assert.equal(issue.severity, "error");
  assert.equal(issue.message, "YouTube Shorts: 100 px past the bottom margin");
});

test("catches text under TikTok's button column, but not beside or above it", () => {
  const check = (x, y) => lintBoxes([{ x, y, width: 200, height: 100 }], { platforms: ["tiktok"] });
  assert.match(check(700, 1000)[0].message, /120 px under the button column/);
  assert.deepEqual(check(580, 1000), []);
  assert.deepEqual(check(700, 740), []);
});

test("scales the margins with the canvas", () => {
  const half = { x: 50, y: 600, width: 350, height: 74 };
  const issues = lintBoxes([half], { platforms: ["youtube"], canvas: { width: 540, height: 960 } });
  assert.match(issues[0].message, /50 px past the bottom margin/);
});

test("rejects input it cannot judge", () => {
  assert.throws(() => safeArea(all, { width: 1920, height: 1080 }), /only known for 9:16/);
  assert.throws(() => safeArea(["myspace"]), /Unknown platform "myspace"/);
  assert.throws(() => safeArea(["constructor"]), /Unknown platform/);
  assert.throws(() => safeArea([]), /at least one platform/);
  assert.throws(() => lintBoxes([{ x: 1, y: 1, width: 0, height: 5 }]), /Box 1 needs/);
  assert.throws(() => lintBoxes([null]), /Box 1 needs/);
});
