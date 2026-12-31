import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { unzipSync } from 'fflate';
import { countOf, regions, schoolsOf, TOTAL } from '../src/lib/data.js';
import { bytesOf, FILES, REGION_FILES } from '../src/lib/downloads.js';
import { NPSN, wordsOf } from '../src/lib/search.js';

// Cloudflare's free plan allows 20,000 files per deployment and 25 MiB per file.
const MAX_FILES = 19000;
const MAX_FILE_BYTES = 24 * 1024 * 1024;
const DIST_DIR = 'dist';
const read = (file) => readFileSync(path.join(DIST_DIR, file));

const files = readdirSync(DIST_DIR, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => path.relative(DIST_DIR, path.join(entry.parentPath, entry.name)));
const pages = files.filter((file) => file.endsWith('.html')).map((file) => ({ file, html: read(file).toString() }));
const problems = [];
const check = (isRight, problem) => isRight || problems.push(problem);

console.log(`${DIST_DIR}/ has ${files.length} files (limit ${MAX_FILES}).`);
check(files.length <= MAX_FILES, `Too many files: ${files.length}`);
check(!files.some((file) => file.endsWith('.map')), 'Source maps must not be public');

for (const file of files.filter((name) => statSync(path.join(DIST_DIR, name)).size > MAX_FILE_BYTES)) {
  check(false, `${file} is over 24 MiB`);
}

// Cloudflare serves the nearest 404.html up the path, one per language.
for (const file of ['404.html', 'en/404.html']) {
  check(files.includes(file), `${file} is missing`);
}

// Every download has the bytes of `data/`.
const zip = unzipSync(read('download/sekolah.zip'));

check(
  ['about.json', 'README.md'].every((name) => zip[`sekolah/${name}`]?.length),
  'The zip does not say what the data is',
);

for (const name of [...FILES, ...REGION_FILES]) {
  const bytes = bytesOf(name);
  const inZip = zip[`sekolah/${REGION_FILES.includes(name) ? 'schools/' : ''}${name}.csv`];

  check(bytes.equals(read(`csv/${name}.csv`)), `csv/${name}.csv is not the file of data/`);
  check(inZip && bytes.equals(inZip), `${name}.csv in the zip is not the file of data/`);
}

// The search has every school as it is in `data/`: in the file of its region, and in the files of its number and its name.
const same = (one, other) => JSON.stringify(one) === JSON.stringify(other);
const schools = new Map(
  regions.flatMap(({ code }) => schoolsOf(code).map(({ npsn, name, type }) => [npsn, [npsn, name, type, code]])),
);
const { sizes } = JSON.parse(read('cari/index.json'));
const byNumber = new Set();

for (const [start, size] of Object.entries(sizes)) {
  const found = JSON.parse(read(`cari/${start}.json`));

  check(found.length === size, `cari/${start}.json has ${found.length} schools, not ${size}`);

  for (const school of found) {
    const words = [school[0].toLowerCase(), ...wordsOf(school[1])];

    check(same(school, schools.get(school[0])), `cari/${start}.json has a wrong ${school[0]}`);
    check(
      words.some((word) => word.startsWith(start)),
      `cari/${start}.json has ${school[0]} without such a word`,
    );

    if (words[0].startsWith(start)) {
      byNumber.add(school[0]);
    }
  }
}

check(schools.size === TOTAL && byNumber.size === TOTAL, `The search finds ${byNumber.size} of ${TOTAL} schools`);
check(
  [...schools.keys()].every((npsn) => NPSN.test(npsn)),
  'A link cannot open every school',
);

for (const { code, slug } of regions) {
  const inRegion = JSON.parse(read(`cari/daerah/${code}.json`));
  const card = JSON.parse(read(`api/wilayah/${code}.json`));

  check(
    inRegion.length === countOf(code) &&
      inRegion.every((school) => school[3] === code && same(school, schools.get(school[0]))),
    `cari/daerah/${code}.json does not have the schools of ${code}`,
  );
  check(
    card.code === code &&
      card.url.id === `https://sekolah.datatins.com/daerah/${slug}/` &&
      card.url.en === `https://sekolah.datatins.com/en/daerah/${slug}/` &&
      existsSync(path.join(DIST_DIR, `daerah/${slug}/index.html`)) &&
      card.figures[0].value.en === countOf(code).toLocaleString('en') &&
      /^\d+\.\d$/.test(card.figures[1].value.en),
    `api/wilayah/${code}.json is wrong`,
  );
}

// Search engines get exactly the pages that have an address of their own.
const addresses = pages.flatMap(({ html }) => html.match(/(?<=<link rel="canonical" href=")[^"]+/g) ?? []);
const listed =
  read('sitemap.xml')
    .toString()
    .match(/(?<=<loc>)[^<]+/g) ?? [];

check(listed.length && String(listed.sort()) === String(addresses.sort()), 'sitemap.xml does not have all pages');

// Every link inside the site leads somewhere.
const isThere = (href) => {
  const file = decodeURI(href.replace(/[?#].*/, '').slice(1));

  return existsSync(path.join(DIST_DIR, file.endsWith('/') || !file ? `${file}index.html` : file));
};
const links = new Set(pages.flatMap(({ html }) => html.match(/(?<=href=")\/(?!\/)[^"]*/g) ?? []));

for (const href of [...links].filter((link) => !isThere(link))) {
  check(false, `A link leads nowhere: ${href}`);
}

for (const { file, html } of pages.filter((page) => page.html.includes('rel="canonical"'))) {
  const isEnglish = html.includes('<html lang="en"');
  const picture = isEnglish ? 'og-en.png' : 'og.png';

  check(
    html.includes(`<meta property="og:image" content="https://sekolah.datatins.com/${picture}"`),
    `${file}: picture`,
  );
  check(html.includes('OpenStreetMap contributors'), `${file} does not name OpenStreetMap`);
}

// PagePatrol counts each page once, without holding up the other scripts, and lists the broken links that lead to a 404 page.
for (const { file, html } of pages) {
  const tags = html.match(/<script[^>]*patrol\.risanb\.com[^>]*>/g) ?? [];
  const isMissing = path.basename(file) === '404.html';

  check(
    tags.length === 1 &&
      /\sasync\b/.test(tags[0]) &&
      tags[0].includes('data-site="sekolah.datatins.com"') &&
      tags[0].includes('data-missing') === isMissing &&
      tags[0].includes('data-auto="false"') === isMissing,
    `${file} does not have the right PagePatrol script`,
  );
}

// See `older-phones` in astro.config.mjs. Pages have scripts and styles inside too.
const NEWER_CODE = /\bstatic\s*\{|@media[^{]*[<>]/;

for (const file of files.filter((name) => /\.(js|css|html)$/.test(name))) {
  check(!NEWER_CODE.test(read(file).toString()), `Older phones cannot read ${file}`);
}

if (problems.length) {
  console.error(`${problems.slice(0, 20).join('\n')}\n${problems.length} problems`);
  process.exit(1);
}
