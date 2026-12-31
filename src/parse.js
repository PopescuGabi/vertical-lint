// Turns caption files into { kind, items: [{ text, startMs, endMs }] }.
// kind "words": one item per spoken word, grouped into pages later.
// kind "cues":  one item per caption as it appears on screen.

const TIME = String.raw`(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})`;
const CUE_LINE = new RegExp(String.raw`^\s*${TIME}\s*-->\s*${TIME}(?:\s.*)?$`);

const toMs = (h, m, s, ms) =>
  Number(h ?? 0) * 3_600_000 + Number(m) * 60_000 + Number(s) * 1000 + Number(ms.padEnd(3, "0"));

const ENTITIES = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&nbsp;": " ", "&lrm;": "", "&rlm;": "" };

const cleanText = (text) =>
  text
    .replace(/\{\\[^}]*\}/g, "")
    .replace(/<\/?[a-zA-Z][^>]*>|<\d[\d:.]*>/g, "")
    .replace(/&(?:amp|lt|gt|nbsp|lrm|rlm);/g, (e) => ENTITIES[e])
    .trim();

/** Parses SRT or WebVTT. Both share the same cue layout. */
export function parseSubtitles(source) {
  const blocks = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split(/\n[ \t]*\n+/);
  const items = [];
  for (const block of blocks) {
    const lines = block.split("\n");
    const at = lines.findIndex((line) => line.includes("-->"));
    if (at === -1 || /^(NOTE|STYLE|REGION)\b/.test(lines[0])) continue;
    const m = CUE_LINE.exec(lines[at]);
    if (!m) throw new Error(`Cannot read the cue timing "${lines[at].trim()}"`);
    const text = cleanText(lines.slice(at + 1).join("\n"));
    if (!text) continue;
    items.push({ text, startMs: toMs(...m.slice(1, 5)), endMs: toMs(...m.slice(5, 9)) });
  }
  if (items.length === 0) throw new Error("No captions found");
  return { kind: "cues", items };
}

/**
 * Accepts Remotion `Caption[]` (word or phrase level), `TikTokPage[]`,
 * or `{ pages: TikTokPage[] }` as returned by createTikTokStyleCaptions().
 */
export function parseCaptionData(data) {
  const list = Array.isArray(data) ? data : data?.pages;
  if (!Array.isArray(list)) throw new Error("Expected an array of captions, or an object with a `pages` array");
  if (list.length === 0) throw new Error("No captions found");

  const items = list.map((c, i) => {
    if (typeof c?.text !== "string" || typeof c.startMs !== "number") {
      throw new Error(`Caption ${i + 1} needs a string "text" and a number "startMs"`);
    }
    const endMs = typeof c.endMs === "number" ? c.endMs : c.startMs + c.durationMs;
    if (typeof endMs !== "number" || Number.isNaN(endMs)) {
      throw new Error(`Caption ${i + 1} needs a number "endMs" or "durationMs"`);
    }
    return { text: c.text, startMs: c.startMs, endMs };
  });

  const arePages = list.some((c) => Array.isArray(c.tokens));
  const singleWords = items.filter((c) => !/\s/.test(c.text.trim())).length;
  return { kind: !arePages && singleWords / items.length > 0.8 ? "words" : "cues", items };
}

/** Parses the contents of a .json, .srt or .vtt file, picking the format from the content. */
export function parseCaptions(source) {
  if (!/^\uFEFF?\s*[[{]/.test(source)) return parseSubtitles(source);
  let data;
  try {
    data = JSON.parse(source.replace(/^\uFEFF/, ""));
  } catch (error) {
    throw new Error(`Invalid JSON: ${error.message}`);
  }
  return parseCaptionData(data);
}
