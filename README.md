# vertical-lint

A linter for vertical video. It checks captions and text placement before you post to Instagram Reels, TikTok or YouTube Shorts.

- **Reading speed:** captions that go by too fast to read
- **Timing:** captions that flash, overlap or have broken timestamps
- **Safe zones:** text that ends up under the platform's buttons or description

It works on caption files and coordinates, so it needs no video file, no FFmpeg and no dependencies. It runs on Node.js 22 or newer.

## Install

It is not on npm yet, so install it from GitHub into your project:

```bash
npm install --save-dev github:PopescuGabi/vertical-lint
```

## Use it

```bash
npx vertical-lint captions.json --box 80,1000,780,150
```

```text
captions.json
  0:03.00  warning  reading-speed   41.1 characters/s (limit 17)  "Extraordinarily complicated vocabulary."

Safe zones
           error    safe-zone       TikTok: 40 px past the left margin, 80 px under the button column  "box 1"
  Safe on every chosen platform: x 120, y 288, width 660, height 960

Checked 3 captions and 1 box: 1 error, 1 warning
```

`--box` is `x,y,width,height` in pixels: the area your captions or titles occupy. To see the area that is safe everywhere:

```bash
npx vertical-lint zones --platform instagram,tiktok
```

Run `npx vertical-lint --help` for all options. The exit code is `0` when there are no errors, `1` when there are, and `2` when it could not run. Reading-speed warnings do not fail the run unless you add `--strict`, because fast captions are sometimes a choice.

## Caption files

| Format | How it is read |
|---|---|
| `.srt`, `.vtt` | Each cue is one caption |
| Remotion `Caption[]` JSON | Single words are grouped into pages of about 3 words |
| `createTikTokStyleCaptions()` result, saved as JSON | Each page is one caption |

If you group words your own way in Remotion, save the pages and check those. The built-in grouping is only an estimate of what appears on screen. It avoids ending a page on words such as "the" or "to"; use `--lang ro` for Romanian.

## Use it in code

```js
import { lintBoxes, lintCaptions, parseCaptions, safeArea } from "vertical-lint";

const { issues } = lintCaptions(parseCaptions(fileContents), { maxCps: 20 });
const boxIssues = lintBoxes([{ x: 120, y: 900, width: 660, height: 200 }], { platforms: ["tiktok"] });
const { x, y, width, height } = safeArea(["instagram", "youtube"]);
```

## Where the safe zones come from

Margins in pixels at 1080×1920, checked on 31 December 2026. They come from guidelines for **ads**; the interface over organic posts may differ.

| Platform | Top | Bottom | Left | Right | Source |
|---|---|---|---|---|---|
| Instagram Reels | 269 | 672 | 65 | 65 | [Meta Ads Guide](https://www.facebook.com/business/ads-guide/update/video/instagram-reels) (14% / 35% / 6%) |
| YouTube Shorts | 288 | 672 | 48 | 192 | [Google's safe zone PDF](https://services.google.com/fh/files/misc/universalsafezones-youtube.pdf) |
| TikTok | 240 | 660 | 120 | 120 | [Socialync](https://www.socialync.io/tools/safe-zones/tiktok), **unofficial** |

TikTok only provides template files, and third-party readings of them disagree. The TikTok zone also includes a button column (x 780–960, y 840–1260).

## Not covered yet

It does not look at the video itself, so it cannot find text in the picture, text over faces, or loudness problems.

To check a rendered video for flashes, double exposure or text in the unsafe area, see [justas-reverb/reel-lint](https://github.com/justas-reverb/reel-lint), a separate project.

## Contribute

Bug reports and pull requests are welcome. Corrections to the safe-zone numbers are especially useful; please link the source. There is nothing to install, so to run the tests:

```bash
node --test
```

## License

MIT
