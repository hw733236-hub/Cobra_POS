// Renders the Cobra app-icon source SVG into the PNG set the PWA / iOS need.
// Usage (from web/): node scripts/build-icons.mjs [--preview]
// Regenerate whenever the brand mark changes; output goes to public/icons.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const CHROME =
  process.env.CHROME_PATH ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, '..', 'public', 'icons');
const previewDir = join(tmpdir(), 'cobra-icon-preview');
const wantPreview = process.argv.includes('--preview');

const GLYPH =
  'M 50.50 55.00 C 42.50 62.00 36.92 68.17 31.00 76.00 C 25.08 83.83 19.33 93.08 15.00 102.00 C 10.67 110.92 7.50 119.08 5.00 129.50 C 2.50 139.92 0.83 122.67 0.00 164.50 C -0.83 206.33 -0.33 340.83 0.00 380.50 C 0.33 420.17 1.00 395.75 2.00 402.50 C 3.00 409.25 3.83 413.83 6.00 421.00 C 8.17 428.17 11.00 437.17 15.00 445.50 C 19.00 453.83 25.17 464.00 30.00 471.00 C 34.83 478.00 39.33 482.58 44.00 487.50 C 48.67 492.42 52.08 495.83 58.00 500.50 C 63.92 505.17 70.42 510.33 79.50 515.50 C 88.58 520.67 103.00 527.50 112.50 531.50 C 122.00 535.50 128.25 537.17 136.50 539.50 C 144.75 541.83 149.00 543.50 162.00 545.50 C 175.00 547.50 194.92 550.67 214.50 551.50 C 234.08 552.33 262.75 551.33 279.50 550.50 C 296.25 549.67 303.58 548.17 315.00 546.50 C 326.42 544.83 335.50 543.33 348.00 540.50 C 360.50 537.67 379.00 532.67 390.00 529.50 C 401.00 526.33 404.17 525.17 414.00 521.50 C 423.83 517.83 439.42 511.67 449.00 507.50 L 471.50 496.50 L 472.00 407.50 L 471.00 406.00 L 463.00 406.00 L 436.00 442.50 C 426.92 453.33 418.00 462.25 408.50 471.00 C 399.00 479.75 390.08 487.33 379.00 495.00 C 367.92 502.67 354.17 511.00 342.00 517.00 C 329.83 523.00 315.17 527.83 306.00 531.00 C 296.83 534.17 294.25 534.50 287.00 536.00 C 279.75 537.50 272.25 539.17 262.50 540.00 C 252.75 540.83 237.50 541.17 228.50 541.00 C 219.50 540.83 214.75 540.00 208.50 539.00 C 202.25 538.00 197.92 537.33 191.00 535.00 C 184.08 532.67 173.17 528.17 167.00 525.00 C 160.83 521.83 158.25 519.58 154.00 516.00 C 149.75 512.42 145.58 508.50 141.50 503.50 C 137.42 498.50 133.00 492.33 129.50 486.00 C 126.00 479.67 123.00 472.50 120.50 465.50 C 118.00 458.50 116.17 452.00 114.50 444.00 C 112.83 436.00 111.42 427.42 110.50 417.50 C 109.58 407.58 109.25 427.33 109.00 384.50 C 108.75 341.67 108.75 205.17 109.00 160.50 C 109.25 115.83 109.75 127.33 110.50 116.50 C 111.25 105.67 112.00 102.67 113.50 95.50 C 115.00 88.33 117.17 80.00 119.50 73.50 C 121.83 67.00 124.50 61.67 127.50 56.50 C 130.50 51.33 133.67 46.83 137.50 42.50 C 141.33 38.17 145.42 34.17 150.50 30.50 C 155.58 26.83 162.00 23.17 168.00 20.50 C 174.00 17.83 180.25 16.00 186.50 14.50 C 192.75 13.00 198.00 12.08 205.50 11.50 C 213.00 10.92 223.92 10.83 231.50 11.00 C 239.08 11.17 244.08 11.58 251.00 12.50 C 257.92 13.42 263.67 14.17 273.00 16.50 C 282.33 18.83 294.25 21.50 307.00 26.50 C 319.75 31.50 338.50 40.67 349.50 46.50 C 360.50 52.33 365.42 56.17 373.00 61.50 C 380.58 66.83 385.83 70.17 395.00 78.50 C 404.17 86.83 419.50 102.08 428.00 111.50 C 436.50 120.92 440.50 126.75 446.00 135.00 L 461.00 161.00 L 471.50 162.00 L 471.50 9.50 L 455.00 10.00 L 451.00 40.00 L 449.00 40.50 L 375.00 19.00 C 352.17 13.25 332.00 9.17 312.00 6.00 C 292.00 2.83 272.25 1.00 255.00 0.00 C 237.75 -1.00 220.25 -0.33 208.50 0.00 C 196.75 0.33 194.00 0.83 184.50 2.00 C 175.00 3.17 163.50 4.33 151.50 7.00 C 139.50 9.67 124.58 13.50 112.50 18.00 C 100.42 22.50 89.33 27.83 79.00 34.00 C 68.67 40.17 58.50 48.00 50.50 55.00';

const INK = '#111210';
const CREAM = '#EDE6D6';

// Glyph bounding box in its own coordinates.
const BB = { x0: 0, y0: -1, w: 472, h: 552.5 };

function svg({ size = 512, glyphRatio, bg = INK, fg = CREAM, round = 0, nudgeX = 0 }) {
  const s = (size * glyphRatio) / BB.h;
  const tx = (size - BB.w * s) / 2 - BB.x0 * s + nudgeX * size;
  const ty = (size - BB.h * s) / 2 - BB.y0 * s;
  const corner = round ? ` rx="${size * round}" ry="${size * round}"` : '';
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="Cobra app icon">
  <rect width="${size}" height="${size}"${corner} fill="${bg}" />
  <g transform="translate(${tx.toFixed(2)} ${ty.toFixed(2)}) scale(${s.toFixed(5)})">
    <path fill="${fg}" fill-rule="evenodd" d="${GLYPH}" />
  </g>
</svg>
`;
}

function render(svgSource, size, outPng) {
  const stamp = `${size}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const tmp = join(tmpdir(), `cobra-icon-${stamp}.html`);
  const svgFile = join(tmpdir(), `cobra-icon-${stamp}.svg`);
  writeFileSync(svgFile, svgSource);
  writeFileSync(
    tmp,
    `<!DOCTYPE html><html><body style="margin:0;padding:0;overflow:hidden;background:${INK}">` +
      `<img src="file:///${svgFile.replace(/\\/g, '/')}" width="${size}" height="${size}" style="display:block">` +
      `</body></html>`,
  );
  shoot(tmp, size, outPng);
  rmSync(tmp, { force: true });
  rmSync(svgFile, { force: true });
  return outPng;
}

/** Renders the brand logo PNG itself into a square tile of the requested size. */
function renderLogo(logoDataUrl, size, ratio, outPng) {
  const stamp = `${size}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const tmp = join(tmpdir(), `cobra-logo-${stamp}.html`);
  const inner = Math.round(size * ratio);
  writeFileSync(
    tmp,
    `<!DOCTYPE html><html><body style="margin:0;padding:0;overflow:hidden;background:${INK}">` +
      `<div style="width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;overflow:hidden;background:${INK}">` +
      `<img src="${logoDataUrl}" width="${inner}" height="${inner}" style="display:block">` +
      `</div></body></html>`,
  );
  shoot(tmp, size, outPng);
  rmSync(tmp, { force: true });
  return outPng;
}

function shoot(htmlFile, size, outPng) {
  execFileSync(CHROME, [
    '--headless=new',
    '--disable-gpu',
    '--hide-scrollbars',
    '--force-device-scale-factor=1',
    `--window-size=${size},${size}`,
    `--screenshot=${outPng}`,
    `file:///${htmlFile.replace(/\\/g, '/')}`,
  ]);
}

mkdirSync(outDir, { recursive: true });

// Tile proportions: maskable keeps a wide safe area, favicons get tighter crops.
const ANY = 0.66; // ~338px tall glyph in a 512 tile

// 1) Brand marks first: they are the single source for the app icons below.
const brandDir = join(here, '..', 'public', 'brand');
mkdirSync(brandDir, { recursive: true });
const brandMarks = [
  { file: 'cobra-logo.png', svg: svg({ size: 512, glyphRatio: ANY }) },
  { file: 'cobra-logo-cream.png', svg: svg({ size: 512, glyphRatio: ANY, bg: CREAM, fg: INK }) },
];
for (const m of brandMarks) {
  render(m.svg, 512, join(brandDir, m.file));
  console.log('wrote brand/' + m.file);
}

// 2) PWA / iOS icon set is rendered straight from the logo image, so
//    "Add to Home Screen" always shows the logo tile itself.
const logoDataUrl = `data:image/png;base64,${readFileSync(
  join(brandDir, 'cobra-logo.png'),
).toString('base64')}`;

writeFileSync(join(outDir, 'icon.svg'), svg({ glyphRatio: ANY }));

const targets = [
  // ratio 1 = the logo fills the whole tile (same crop as the brand mark)
  { name: 'icon-512.png', size: 512, ratio: 1 },
  { name: 'icon-192.png', size: 192, ratio: 1 },
  { name: 'apple-touch-icon.png', size: 180, ratio: 1 },
  // maskable: keep the mark inside the system safe circle
  { name: 'icon-maskable-512.png', size: 512, ratio: 0.78 },
  { name: 'favicon-32.png', size: 32, ratio: 1 },
  { name: 'favicon-16.png', size: 16, ratio: 1 },
];

for (const t of targets) {
  renderLogo(logoDataUrl, t.size, t.ratio, join(outDir, t.name));
  console.log('wrote', t.name);
}

// Optional previews of alternate tile directions (temp dir, never shipped).
if (wantPreview) {
  mkdirSync(previewDir, { recursive: true });
  const variants = [
    { name: 'preview-ink-cream.png', svg: svg({ size: 512, glyphRatio: ANY }) },
    {
      name: 'preview-primary-blue.png',
      svg: svg({ size: 512, glyphRatio: ANY, bg: '#3556C9', fg: '#F3F1FF' }),
    },
    { name: 'preview-cream-ink.png', svg: svg({ size: 512, glyphRatio: ANY, bg: CREAM, fg: INK }) },
  ];
  for (const v of variants) render(v.svg, 512, join(previewDir, v.name));
  console.log('previews in', previewDir);
}
