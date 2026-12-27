// Draws the Android app icons, notification icon and launch screens from the same brand mark as
// render-icons.mjs (components/brand/BrandMark.tsx), straight into android/app/src/main/res, plus the
// 512px Google Play icon into ./play-icon.png. Run from the repo root: node scripts/brand/render-android.mjs
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');

const RES = 'android/app/src/main/res';
const FOREST = '#183f32';
const GOLD = '#f6c65b';
const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };

// The mark is drawn on a 64-unit grid; its strokes span about 50 units around (32, 30.5).
const markPaths = (stroke, fillOpacity) => `
  <path d="M32 6v7M17 10l3.5 6M47 10l-3.5 6M9 21l6 3M55 21l-6 3" stroke="${stroke}" stroke-width="3.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M14 30 32 23l18 7-18 7z" fill="${stroke}" fill-opacity="${fillOpacity}" stroke="${stroke}" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M14 30v17l18 8 18-8V30M32 37v18" stroke="${stroke}" stroke-width="3.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
/** The mark, `width` px wide, centred in a w × h canvas. */
const mark = (w, h, width, color = GOLD, fillOpacity = 0.22) => {
  const s = width / 50;
  return `<g transform="translate(${w / 2 - 32 * s} ${h / 2 - 30.5 * s}) scale(${s})">${markPaths(color, fillOpacity)}</g>`;
};
const gradient = `<defs>
    <radialGradient id="g" cx="50%" cy="38%" r="75%"><stop offset="0" stop-color="#22543f"/><stop offset="1" stop-color="#132f25"/></radialGradient>
    <radialGradient id="glow" cx="50%" cy="40%" r="40%"><stop offset="0" stop-color="${GOLD}" stop-opacity="0.22"/><stop offset="1" stop-color="${GOLD}" stop-opacity="0"/></radialGradient>
  </defs>`;
const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
const background = (w, h) => `${gradient}<rect width="${w}" height="${h}" fill="url(#g)"/><rect width="${w}" height="${h}" fill="url(#glow)"/>`;

const jobs = [];
for (const [d, k] of Object.entries(DENSITIES)) {
  // Adaptive icon layers are 108dp; launchers show the middle 72dp and may crop to a circle (66dp).
  const a = 108 * k;
  jobs.push([`mipmap-${d}/ic_launcher_foreground.png`, svg(a, a, mark(a, a, 40 * k))]);
  jobs.push([`mipmap-${d}/ic_launcher_background.png`, svg(a, a, background(a, a))]);
  jobs.push([`mipmap-${d}/ic_launcher_monochrome.png`, svg(a, a, mark(a, a, 40 * k, '#ffffff', 0.3))]);
  // Older Android (7.x) uses these whole 48dp icons.
  const l = 48 * k;
  jobs.push([`mipmap-${d}/ic_launcher.png`, svg(l, l, `<clipPath id="c"><rect width="${l}" height="${l}" rx="${l * 0.2}"/></clipPath><g clip-path="url(#c)">${background(l, l)}${mark(l, l, l * 0.56)}</g>`)]);
  jobs.push([`mipmap-${d}/ic_launcher_round.png`, svg(l, l, `<clipPath id="c"><circle cx="${l / 2}" cy="${l / 2}" r="${l / 2}"/></clipPath><g clip-path="url(#c)">${background(l, l)}${mark(l, l, l * 0.52)}</g>`)]);
  // Status bar icon: white on clear, 24dp.
  const n = 24 * k;
  jobs.push([`drawable-${d}/ic_stat_notify.png`, svg(n, n, mark(n, n, 21 * k, '#ffffff', 0.35))]);
  // Android 12+ launch screen icon: 288dp, the mark inside the middle 192dp circle.
  const sp = 288 * k;
  jobs.push([`drawable-${d}/splash_icon.png`, svg(sp, sp, mark(sp, sp, 118 * k))]);
}
// Android 7-11 launch screen: a full picture, one per size Capacitor made.
const SPLASH = {
  'drawable/splash.png': [480, 320],
  'drawable-port-mdpi/splash.png': [320, 480], 'drawable-port-hdpi/splash.png': [480, 800], 'drawable-port-xhdpi/splash.png': [720, 1280],
  'drawable-port-xxhdpi/splash.png': [960, 1600], 'drawable-port-xxxhdpi/splash.png': [1280, 1920],
  'drawable-land-mdpi/splash.png': [480, 320], 'drawable-land-hdpi/splash.png': [800, 480], 'drawable-land-xhdpi/splash.png': [1280, 720],
  'drawable-land-xxhdpi/splash.png': [1600, 960], 'drawable-land-xxxhdpi/splash.png': [1920, 1280],
};
for (const [f, [w, h]] of Object.entries(SPLASH)) jobs.push([f, svg(w, h, `<rect width="${w}" height="${h}" fill="${FOREST}"/>${mark(w, h, Math.min(w, h) * 0.26)}`)]);

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ deviceScaleFactor: 1 });
  const shoot = async (path, s) => {
    const [, w, h] = s.match(/width="([\d.]+)" height="([\d.]+)"/).map(Number);
    await p.setViewportSize({ width: Math.round(w), height: Math.round(h) });
    await p.setContent(`<html><body style="margin:0;background:transparent">${s}</body></html>`);
    await p.screenshot({ path, omitBackground: true, clip: { x: 0, y: 0, width: Math.round(w), height: Math.round(h) } });
  };
  for (const [f, s] of jobs) {
    mkdirSync(`${RES}/${f.split('/')[0]}`, { recursive: true });
    await shoot(`${RES}/${f}`, s);
  }
  // Google Play listing icon: 512px square, no rounding (Play rounds it).
  await shoot('play-icon.png', svg(512, 512, `${background(512, 512)}${mark(512, 512, 270)}`));
  await b.close();
})();
