// The files to download, at build time.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { zipSync } from 'fflate';
import { DATA_DIR, regions } from './data.js';

// In the order of the page.
export const FILES = ['summary', 'osm-positions', 'madrasah', 'regencies', 'districts', 'hidden'];
export const REGION_FILES = regions.map(({ code }) => code);

export const bytesOf = (name) =>
  readFileSync(path.join(DATA_DIR, REGION_FILES.includes(name) ? `schools/${name}.csv` : `${name}.csv`));

let zip;

// The same bytes on every build.
export function allZip() {
  zip ??= zipSync(
    Object.fromEntries([
      ...FILES.map((name) => [`sekolah/${name}.csv`, bytesOf(name)]),
      ...REGION_FILES.map((name) => [`sekolah/schools/${name}.csv`, bytesOf(name)]),
      ['sekolah/about.json', readFileSync(path.join(DATA_DIR, 'about.json'))],
      ['sekolah/README.md', readFileSync('README.md')],
    ]),
    { level: 6, mtime: new Date('2026-01-01T00:00:00') },
  );

  return zip;
}
