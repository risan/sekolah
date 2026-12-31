// Draws the icons and the share pictures in public/ from favicon.svg. Run it by hand after a change of the logo or the name.
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const FONT = readFileSync(
  'node_modules/@fontsource-variable/schibsted-grotesk/files/schibsted-grotesk-latin-wght-normal.woff2',
).toString('base64');
const TITLES = {
  'og.png': 'Seperti apa sekolah<br>di daerahmu?',
  'og-en.png': 'What are the schools<br>near you like?',
};
const logo = readFileSync('public/favicon.svg', 'utf8');
const shapes = logo.match(/<path.*(?=<\/g>)/)[0];
const faint = shapes.replace('#f3f1ec', '#404aa3');

const share = (title) => `<style>
  @font-face { font-family: Grotesk; src: url(data:font/woff2;base64,${FONT}); font-weight: 400 900; }
  body { position: relative; width: 1200px; height: 630px; margin: 0; overflow: hidden; background: #2e3a8c; color: #f3f1ec; font-family: Grotesk; }
  b { position: absolute; top: 80px; left: 80px; display: flex; align-items: center; gap: 22px; font-size: 44px; }
  h1 { position: absolute; bottom: 146px; left: 80px; margin: 0; font-size: 64px; line-height: 68px; letter-spacing: -0.015em; }
  p { position: absolute; bottom: 78px; left: 80px; margin: 0; color: #c4c9e6; font-size: 30px; }
  .big { position: absolute; top: 105px; right: -70px; }
</style>
<svg class="big" width="430" height="430" viewBox="0 0 24 24">${faint}</svg>
<b><svg width="50" height="50" viewBox="0 0 24 24">${shapes}</svg>Sekolah</b><h1>${title}</h1><p>sekolah.datatins.com</p>`;

const browser = await chromium.launch();
const page = await browser.newPage();

async function draw(html, width, height) {
  await page.setViewportSize({ width, height });
  await page.setContent(html);
  await page.evaluate(() => document.fonts.ready);

  return page.screenshot({ omitBackground: true });
}

const icon = (size, svg) =>
  draw(
    `<style>body{margin:0}svg{display:block}</style>${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}`,
    size,
    size,
  );

for (const [file, title] of Object.entries(TITLES)) {
  writeFileSync(`public/${file}`, await draw(share(title), 1200, 630));
}

// The phone rounds the corners itself.
writeFileSync('public/apple-touch-icon.png', await icon(180, logo.replace(' rx="4"', '')));

// An .ico file is a small header with a PNG after it.
const png = await icon(32, logo);
const header = Buffer.alloc(22);

header.writeUInt16LE(1, 2);
header.writeUInt16LE(1, 4);
header.writeUInt8(32, 6);
header.writeUInt8(32, 7);
header.writeUInt16LE(1, 10);
header.writeUInt16LE(32, 12);
header.writeUInt32LE(png.length, 14);
header.writeUInt32LE(22, 18);
writeFileSync('public/favicon.ico', Buffer.concat([header, png]));
await browser.close();
