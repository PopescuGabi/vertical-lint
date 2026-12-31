export type CaptionItem = { text: string; startMs: number; endMs: number };
export type ParsedCaptions = { kind: "words" | "cues"; items: CaptionItem[] };
export type Page = CaptionItem & { cps: number };

export type Issue = {
  rule: "invalid-timing" | "overlap" | "reading-speed" | "min-duration" | "safe-zone";
  severity: "error" | "warning";
  message: string;
  text: string;
  startMs?: number;
  platform?: PlatformId;
};

export type CaptionOptions = {
  /** Fastest comfortable reading speed, in characters per second. Default 17. */
  maxCps?: number;
  /** Shortest time a caption may stay on screen. Default 400. */
  minDurationMs?: number;
  /** Words per page when grouping word-level captions. Default 3. */
  maxWords?: number;
  /** How long a grouped page stays up after its last word. Default 350. */
  holdMs?: number;
  /** Language of the words a page should not end on. Default "en". */
  lang?: "en" | "ro";
  /** "auto" groups word-level input only. Default "auto". */
  grouping?: "auto" | "words" | "none";
};

export type PlatformId = "instagram" | "tiktok" | "youtube";
export type Canvas = { width: number; height: number };
export type Rect = { x: number; y: number; width: number; height: number };
export type Box = Rect & { label?: string; startMs?: number };
export type Platform = {
  name: string;
  margins: { top: number; bottom: number; left: number; right: number };
  blocked: (Rect & { name: string })[];
  /** True when the platform itself publishes the numbers. */
  official: boolean;
  source: string;
};

export const CAPTION_DEFAULTS: Required<CaptionOptions>;
export const LANGUAGES: string[];
export const PLATFORMS: Record<PlatformId, Platform>;

export function parseCaptions(source: string): ParsedCaptions;
export function parseSubtitles(source: string): ParsedCaptions;
export function parseCaptionData(data: unknown): ParsedCaptions;
export function countCharacters(text: string): number;
export function groupWords(words: CaptionItem[], options?: Pick<CaptionOptions, "maxWords" | "lang">): CaptionItem[];
export function lintCaptions(captions: ParsedCaptions, options?: CaptionOptions): { pages: Page[]; issues: Issue[] };
export function lintBoxes(boxes: Box[], options?: { platforms?: PlatformId[]; canvas?: Canvas }): Issue[];
export function safeArea(platforms?: PlatformId[], canvas?: Canvas): Rect;
