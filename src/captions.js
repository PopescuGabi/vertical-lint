// Words a caption page should not end on, because they belong to the next word.
const NO_BREAK_AFTER = {
  en: "a an the of to in on at by for from with and or but as is are was were be my your his her its our their this that not no very",
  ro: "în in de la cu pe din prin spre pentru fără sub peste lângă și sau dar că ca a al ale ai un o nu se să mai care cel cea foarte doar ce îți își mă te le ne vă unu una două doi trei patru cinci",
};
export const LANGUAGES = Object.keys(NO_BREAK_AFTER);

export const CAPTION_DEFAULTS = {
  maxCps: 17,
  minDurationMs: 400,
  maxWords: 3,
  holdMs: 350,
  lang: "en",
  grouping: "auto",
};

const OVERLAP_TOLERANCE_MS = 50;
const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });

const bare = (word) => word.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const oneLine = (text) => text.replace(/\s+/g, " ").trim();

/** Characters a viewer reads: spaces count, line breaks count as one space. */
export const countCharacters = (text) => [...segmenter.segment(oneLine(text))].length;

/** Groups word-level captions into short on-screen pages. */
export function groupWords(words, { maxWords = CAPTION_DEFAULTS.maxWords, lang = CAPTION_DEFAULTS.lang } = {}) {
  if (!NO_BREAK_AFTER[lang]) throw new Error(`Unknown language "${lang}". Use one of: ${LANGUAGES.join(", ")}`);
  const noBreak = new Set(NO_BREAK_AFTER[lang].split(" "));
  // Some transcribers mark word starts with a leading space, others leave spaces out.
  const joiner = words.some((w) => /^\s/.test(w.text)) ? "" : " ";
  const pages = [];
  let current = [];
  const flush = () => {
    if (current.length === 0) return;
    pages.push({
      text: oneLine(current.map((w) => w.text).join(joiner)),
      startMs: current[0].startMs,
      endMs: current.at(-1).endMs,
    });
    current = [];
  };
  for (const word of words) {
    current.push(word);
    const endsPhrase = /[.!?,:;…]$/.test(word.text.trim());
    const full = current.length >= maxWords && !noBreak.has(bare(word.text));
    if (endsPhrase || full || current.length > maxWords) flush();
  }
  flush();
  return pages;
}

/** Checks caption timing and reading speed. Returns { pages, issues }. */
export function lintCaptions({ kind, items }, options = {}) {
  const o = { ...CAPTION_DEFAULTS, ...options };
  const asWords = o.grouping === "words" || (o.grouping === "auto" && kind === "words");
  const issues = [];
  const report = (rule, severity, item, message) =>
    issues.push({ rule, severity, message, startMs: item.startMs, text: oneLine(item.text) });

  items.forEach((item, i) => {
    // Transcribers do emit zero-length words, so only whole captions must last longer than 0 ms.
    if (item.startMs < 0 || item.endMs < item.startMs || (!asWords && item.endMs === item.startMs)) {
      report("invalid-timing", "error", item, `runs from ${item.startMs} ms to ${item.endMs} ms`);
    } else if (i > 0 && item.startMs < items[i - 1].startMs) {
      report("invalid-timing", "error", item, "starts before the caption listed above it");
    }
  });
  // Durations mean nothing until the timing is fixed.
  if (issues.length > 0) return { pages: [], issues };

  const pages = asWords ? groupWords(items, o) : items.map((c) => ({ ...c }));
  pages.forEach((page, i) => {
    const next = pages[i + 1];
    if (next && page.endMs - next.startMs > OVERLAP_TOLERANCE_MS) {
      report("overlap", "warning", page, `still on screen ${page.endMs - next.startMs} ms after the next caption starts`);
    }
    // Grouped words stay up briefly after the last word, or until the next page replaces them.
    if (asWords) page.endMs = Math.min(page.endMs + o.holdMs, next?.startMs ?? Infinity);

    const durationMs = page.endMs - page.startMs;
    page.cps = durationMs > 0 ? countCharacters(page.text) / (durationMs / 1000) : Infinity;
    if (page.cps > o.maxCps) {
      // Rounded up, so 17.04 does not read as "17.0 (limit 17)".
      const speed = Number.isFinite(page.cps) ? `${(Math.ceil(page.cps * 10 - 1e-9) / 10).toFixed(1)} characters/s` : "no time on screen";
      report("reading-speed", "warning", page, `${speed} (limit ${o.maxCps})`);
    }
    if (durationMs < o.minDurationMs) {
      report("min-duration", "warning", page, `on screen for ${Math.round(durationMs)} ms (minimum ${o.minDurationMs})`);
    }
  });
  return { pages, issues };
}
