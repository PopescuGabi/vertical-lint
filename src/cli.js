import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { CAPTION_DEFAULTS as D, LANGUAGES, lintCaptions } from "./captions.js";
import { parseCaptions } from "./parse.js";
import { lintBoxes, PLATFORMS, safeArea } from "./zones.js";

const HELP = `vertical-lint: checks captions and safe zones for vertical video

Usage
  vertical-lint <captions.json|.srt|.vtt> [options]
  vertical-lint --box 80,1000,700,150 [options]
  vertical-lint zones [--platform <list>] [--canvas <size>]

Captions
  --max-cps <n>        fastest reading speed, characters per second (${D.maxCps})
  --min-duration <ms>  shortest time a caption stays on screen (${D.minDurationMs})
  --max-words <n>      words per page when grouping single words (${D.maxWords})
  --hold <ms>          time a grouped page stays after its last word (${D.holdMs})
  --lang <code>        language used when grouping words: ${LANGUAGES.join(", ")} (${D.lang})
  --group <mode>       auto, words or none (${D.grouping})

Safe zones
  --box <x,y,w,h>      where text sits, in pixels; repeat for more boxes
  --boxes <file>       JSON array of { x, y, width, height, label?, startMs? }
  --platform <list>    ${Object.keys(PLATFORMS).join(", ")} (default: all)
  --canvas <size>      video size (1080x1920)

Output
  --format <type>      text or json (text)
  --strict             exit with 1 on warnings too
  -h, --help           show this help
  -v, --version        show the version

Exit codes: 0 no errors, 1 problems found, 2 could not run.`;

const OPTIONS = {
  "max-cps": { type: "string" },
  "min-duration": { type: "string" },
  "max-words": { type: "string" },
  hold: { type: "string" },
  lang: { type: "string", default: D.lang },
  group: { type: "string", default: D.grouping },
  box: { type: "string", multiple: true, default: [] },
  boxes: { type: "string" },
  platform: { type: "string", default: Object.keys(PLATFORMS).join(",") },
  canvas: { type: "string", default: "1080x1920" },
  format: { type: "string", default: "text" },
  strict: { type: "boolean", default: false },
  help: { type: "boolean", short: "h" },
  version: { type: "boolean", short: "v" },
};

function number(values, flag, fallback, { min = 0, integer = false } = {}) {
  if (values[flag] === undefined) return fallback;
  const n = values[flag].trim() === "" ? NaN : Number(values[flag]);
  if (!Number.isFinite(n) || n < min || (integer && !Number.isInteger(n))) {
    throw new Error(`--${flag} needs a ${integer ? "whole " : ""}number of at least ${min}, not "${values[flag]}"`);
  }
  return n;
}

function choice(values, flag, allowed) {
  if (!allowed.includes(values[flag])) {
    throw new Error(`--${flag} must be one of: ${allowed.join(", ")}`);
  }
  return values[flag];
}

function parseBox(text, i) {
  const parts = text.split(",").map((p) => (p.trim() === "" ? NaN : Number(p)));
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) {
    throw new Error(`--box needs x,y,width,height, not "${text}"`);
  }
  const [x, y, width, height] = parts;
  return { x, y, width, height, label: `box ${i + 1}` };
}

function parseCanvas(text) {
  const m = /^(\d+)x(\d+)$/i.exec(text);
  if (!m) throw new Error(`--canvas needs a size such as 1080x1920, not "${text}"`);
  return { width: Number(m[1]), height: Number(m[2]) };
}

function inFile(file, action) {
  try {
    return action(readFileSync(file, "utf8"));
  } catch (error) {
    throw new Error(`${file}: ${error.code === "ENOENT" ? "file not found" : error.message}`);
  }
}

function readBoxes(source) {
  const data = JSON.parse(source);
  if (!Array.isArray(data)) throw new Error("expected a JSON array of boxes");
  return data;
}

const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

const time = (ms) => {
  if (ms === undefined) return "";
  const hundredths = Math.floor(Math.max(0, ms) / 10); // whole numbers, so 34160 ms never prints as 34.15
  return `${Math.floor(hundredths / 6000)}:${((hundredths % 6000) / 100).toFixed(2).padStart(5, "0")}`;
};

function formatIssues(issues) {
  return issues.map(
    (i) => `  ${time(i.startMs).padEnd(8)} ${i.severity.padEnd(8)} ${i.rule.padEnd(15)} ${i.message}  "${i.text}"`,
  );
}

function zonesReport(platforms, canvas, format) {
  const area = safeArea(platforms, canvas);
  if (format === "json") return JSON.stringify({ canvas, platforms, safeArea: area }, null, 2);
  return [
    `Largest area that is safe on ${platforms.map((p) => PLATFORMS[p].name).join(", ")} (${canvas.width}x${canvas.height}):`,
    `  x ${area.x}  y ${area.y}  width ${area.width}  height ${area.height}`,
    "",
    "Sources (guidelines for ads; organic posts may differ):",
    ...platforms.map((p) => `  ${PLATFORMS[p].name}: ${PLATFORMS[p].source}${PLATFORMS[p].official ? "" : " (unofficial)"}`),
  ].join("\n");
}

function execute(argv, print) {
  const { values, positionals } = parseArgs({ args: argv, options: OPTIONS, allowPositionals: true });
  if (values.help) return print(HELP), 0;
  if (values.version) {
    print(JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version);
    return 0;
  }

  const format = choice(values, "format", ["text", "json"]);
  const canvas = parseCanvas(values.canvas);
  const platforms = [...new Set(values.platform.split(",").map((p) => p.trim()).filter(Boolean))];
  const area = safeArea(platforms, canvas); // also rejects unknown platforms and sizes early

  if (positionals.length > 1) throw new Error("Check one caption file at a time");
  const [file] = positionals;
  if (file === "zones") return print(zonesReport(platforms, canvas, format)), 0;

  const options = {
    maxCps: number(values, "max-cps", D.maxCps, { min: 1 }),
    minDurationMs: number(values, "min-duration", D.minDurationMs),
    maxWords: number(values, "max-words", D.maxWords, { min: 1, integer: true }),
    holdMs: number(values, "hold", D.holdMs),
    lang: choice(values, "lang", LANGUAGES),
    grouping: choice(values, "group", ["auto", "words", "none"]),
  };
  const boxes = values.box.map(parseBox);
  if (values.boxes) boxes.push(...inFile(values.boxes, readBoxes));
  if (!file && boxes.length === 0) throw new Error("Nothing to check. Pass a caption file or --box. See --help");

  const captions = file ? inFile(file, (source) => lintCaptions(parseCaptions(source), options)) : null;
  const boxIssues = lintBoxes(boxes, { platforms, canvas });
  const issues = [...(captions?.issues ?? []), ...boxIssues];
  const errors = issues.filter((i) => i.severity === "error").length;
  const warnings = issues.length - errors;

  if (format === "json") {
    print(JSON.stringify({ file: file ?? null, captions: captions?.pages.length ?? 0, boxes: boxes.length, errors, warnings, issues }, null, 2));
  } else {
    const lines = [];
    if (captions) lines.push(file, ...formatIssues(captions.issues), "");
    if (boxes.length > 0) {
      lines.push("Safe zones", ...formatIssues(boxIssues));
      if (boxIssues.length > 0) {
        lines.push(`  Safe on every chosen platform: x ${area.x}, y ${area.y}, width ${area.width}, height ${area.height}`);
      }
      lines.push("");
    }
    const checked = [captions?.pages.length && count(captions.pages.length, "caption"), boxes.length && (boxes.length === 1 ? "1 box" : `${boxes.length} boxes`)];
    lines.push(`Checked ${checked.filter(Boolean).join(" and ") || "timing only"}: ${count(errors, "error")}, ${count(warnings, "warning")}`);
    print(lines.join("\n"));
  }
  return errors > 0 || (values.strict && warnings > 0) ? 1 : 0;
}

/** Runs the command line and returns the exit code. */
export function run(argv, { print = console.log, printError = console.error } = {}) {
  try {
    return execute(argv, print);
  } catch (error) {
    printError(`vertical-lint: ${error.message}`);
    return 2;
  }
}
