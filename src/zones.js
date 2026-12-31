// Margins are pixels on a 1080×1920 canvas and scale to other 9:16 sizes.
// They come from guidelines for ADS; the interface over organic posts may differ.
// Checked 2026-12-31.
const BASE = { width: 1080, height: 1920 };

export const PLATFORMS = {
  instagram: {
    name: "Instagram Reels",
    margins: { top: 268.8, bottom: 672, left: 64.8, right: 64.8 }, // 14% / 35% / 6%
    blocked: [],
    official: true,
    source: "https://www.facebook.com/business/ads-guide/update/video/instagram-reels",
  },
  tiktok: {
    name: "TikTok",
    margins: { top: 240, bottom: 660, left: 120, right: 120 },
    blocked: [{ name: "button column", x: 780, y: 840, width: 180, height: 420 }],
    // TikTok only ships template files; these numbers are a third party's reading of them.
    official: false,
    source: "https://www.socialync.io/tools/safe-zones/tiktok",
  },
  youtube: {
    name: "YouTube Shorts",
    margins: { top: 288, bottom: 672, left: 48, right: 192 },
    blocked: [],
    official: true,
    source: "https://services.google.com/fh/files/misc/universalsafezones-youtube.pdf",
  },
};

const TOLERANCE_PX = 1;

function scaleFor(canvas) {
  const { width, height } = canvas;
  if (!(width > 0 && height > 0)) throw new Error("Canvas width and height must be positive numbers");
  if (Math.abs(width / height - BASE.width / BASE.height) > 0.005) {
    throw new Error(`Safe zones are only known for 9:16 video, not ${width}x${height}`);
  }
  return width / BASE.width;
}

function platform(id) {
  if (!Object.hasOwn(PLATFORMS, id)) {
    throw new Error(`Unknown platform "${id}". Use one of: ${Object.keys(PLATFORMS).join(", ")}`);
  }
  return PLATFORMS[id];
}

const scaleRect = (r, s) => ({ ...r, x: r.x * s, y: r.y * s, width: r.width * s, height: r.height * s });

/** Largest rectangle that is safe on every given platform, in whole pixels. */
export function safeArea(platforms = Object.keys(PLATFORMS), canvas = BASE) {
  const s = scaleFor(canvas);
  const zones = platforms.map(platform);
  if (zones.length === 0) throw new Error("Choose at least one platform");
  const margin = (side) => Math.max(...zones.map((z) => z.margins[side]));
  const start = {
    x0: margin("left"),
    y0: margin("top"),
    x1: BASE.width - margin("right"),
    y1: BASE.height - margin("bottom"),
  };
  const area = (r) => Math.max(0, r.x1 - r.x0) * Math.max(0, r.y1 - r.y0);
  const best = zones
    .flatMap((z) => z.blocked)
    .reduce(
      (candidates, b) =>
        candidates.flatMap((r) => {
          const apart = r.x1 <= b.x || r.x0 >= b.x + b.width || r.y1 <= b.y || r.y0 >= b.y + b.height;
          return apart
            ? [r]
            : [
                { ...r, x1: b.x },
                { ...r, x0: b.x + b.width },
                { ...r, y1: b.y },
                { ...r, y0: b.y + b.height },
              ];
        }),
      [start],
    )
    .reduce((a, b) => (area(b) > area(a) ? b : a));
  const x = Math.ceil(best.x0 * s);
  const y = Math.ceil(best.y0 * s);
  return { x, y, width: Math.floor(best.x1 * s) - x, height: Math.floor(best.y1 * s) - y };
}

/** Checks on-screen boxes ({ x, y, width, height, label? }) against each platform's safe zone. */
export function lintBoxes(boxes, { platforms = Object.keys(PLATFORMS), canvas = BASE } = {}) {
  const s = scaleFor(canvas);
  const zones = platforms.map((id) => [id, platform(id)]);
  const issues = [];

  boxes.forEach((box, i) => {
    const valid = ["x", "y", "width", "height"].every((k) => Number.isFinite(box?.[k]));
    if (!valid || box.width <= 0 || box.height <= 0) {
      throw new Error(`Box ${i + 1} needs numbers for x, y, width and height, with a positive size`);
    }
    const right = box.x + box.width;
    const bottom = box.y + box.height;
    const base = {
      rule: "safe-zone",
      severity: "error",
      text: box.label ?? `box ${i + 1}`,
      ...(typeof box.startMs === "number" && { startMs: box.startMs }),
    };

    for (const [id, zone] of zones) {
      const over = {
        top: zone.margins.top * s - box.y,
        bottom: bottom - (canvas.height - zone.margins.bottom * s),
        left: zone.margins.left * s - box.x,
        right: right - (canvas.width - zone.margins.right * s),
      };
      const parts = Object.entries(over)
        .filter(([, px]) => px > TOLERANCE_PX)
        .map(([side, px]) => `${Math.round(px)} px past the ${side} margin`);
      for (const b of zone.blocked.map((r) => scaleRect(r, s))) {
        const dx = Math.min(right, b.x + b.width) - Math.max(box.x, b.x);
        const dy = Math.min(bottom, b.y + b.height) - Math.max(box.y, b.y);
        if (dx > TOLERANCE_PX && dy > TOLERANCE_PX) parts.push(`${Math.round(dx)} px under the ${b.name}`);
      }
      if (parts.length > 0) issues.push({ ...base, platform: id, message: `${zone.name}: ${parts.join(", ")}` });
    }
  });
  return issues;
}
