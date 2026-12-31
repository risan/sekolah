import { readFileSync } from 'node:fs';
import { parseCsv } from '../src/lib/csv.js';
import { allStats, MADRASAH_DATE, regions, schoolsOf } from '../src/lib/data.js';
import { formatDate, formatNumber, formatRatio } from '../src/lib/format.js';
import { checkSelect, choose, expect, PHONE, test } from './fixtures.js';

const cimahi = parseCsv(readFileSync('data/schools/32.77.csv', 'utf8'));
const osm = parseCsv(readFileSync('data/osm-positions.csv', 'utf8'));
const bogor = parseCsv(readFileSync('data/schools/32.01.csv', 'utf8'));

// Before the scripts start, a choice does nothing.
async function open(page, path) {
  await page.goto(path);
  await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
}

const rowsOf = (page) => page.locator('tbody tr:has(button.name)');
const openRow = (page) => page.locator('tr.is-selected');
const details = (page) => page.locator('tr.details');

test('the map page ranks the regions by the chosen number', async ({ page }) => {
  await open(page, '/');

  const rows = page.locator('.region-list > li');
  const highest = (type, measure) =>
    Math.max(...[...allStats()].filter(([code]) => code !== 'all').map(([, types]) => types[type][measure]));

  await expect(rows).toHaveCount(514);
  await expect(rows.first().locator('.food-price')).toHaveText(formatRatio(highest('SD', 'perClass'), 'id'));
  await page.getByRole('button', { name: 'Siswa per guru' }).click();
  await page.getByRole('button', { name: 'SMK', exact: true }).click();
  await expect(page).toHaveURL('/?lihat=perTeacher&jenjang=SMK');
  await expect(rows.first().locator('.food-price')).toHaveText(formatRatio(highest('SMK', 'perTeacher'), 'id'));
  await rows.first().getByRole('button').click();
  await rows.first().getByRole('link').click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Sekolah di');
});

test('the search finds a school and opens it on the page of its region', async ({ page }) => {
  await open(page, '/');
  await page.getByRole('searchbox').fill('sman 3 bandung');
  await page.getByRole('link', { name: 'SMAN 3 BANDUNG' }).click();
  await expect(page).toHaveURL(/\/daerah\/kota-bandung\/\?npsn=20219327/);
  await expect(openRow(page)).toContainText('SMAN 3 BANDUNG');
  await expect(details(page)).toBeInViewport();
  await expect(details(page)).toContainText('20219327');
  await open(page, '/');
  await page.getByRole('searchbox').fill('20219327');
  await expect(page.getByRole('link', { name: 'SMAN 3 BANDUNG' })).toBeVisible();
});

test('the search finds a region, asks for more, and says when nothing fits', async ({ page }) => {
  await open(page, '/en/');

  const search = page.getByRole('searchbox');

  await search.fill('cimahi');
  await expect(page.getByRole('link', { name: 'Kota Cimahi Jawa Barat' })).toHaveAttribute(
    'href',
    '/en/daerah/kota-cimahi/',
  );
  await search.fill('sd negeri 1');
  await expect(page.getByRole('status')).toContainText('Too many schools fit');
  await search.fill('zzzzzz');
  await expect(page.getByRole('status')).toContainText('No school fits');
  await search.fill('');
  await expect(page.locator('.region-list > li')).toHaveCount(514);
});

test('a search that fails can be tried again', async ({ page }) => {
  await page.route('**/cari/index.json*', (route) => route.abort(), { times: 2 });
  await open(page, '/');
  await page.getByRole('searchbox').fill('melong cimahi');
  await page.getByRole('button', { name: 'Coba lagi' }).click();
  await expect(page.getByRole('link', { name: /MELONG/ }).first()).toBeVisible();
});

test('the filters and the order are in the address, and give the schools of the file', async ({ page }) => {
  await open(page, '/daerah/kota-cimahi/');
  await expect(page.locator('.count')).toContainText(`${formatNumber(cimahi.length, 'id')} sekolah.`);

  const wanted = cimahi.filter(({ type, status }) => type === 'SMA' && status === 'public');
  const biggest = wanted.toSorted((a, b) => b.students - a.students)[0];

  await choose(page.getByLabel('Jenjang'), '– SMA');
  await choose(page.getByLabel('Status'), 'Negeri');
  await expect(page).toHaveURL(/jenjang=SMA&status=public/);
  await expect(rowsOf(page)).toHaveCount(wanted.length);
  await expect(rowsOf(page).first()).toContainText(biggest.name);
  await page.getByRole('button', { name: 'Sekolah', exact: true }).click();
  await expect(page).toHaveURL(/urut=name/);
  await expect(page.getByRole('columnheader', { name: 'Sekolah' })).toHaveAttribute('aria-sort', 'ascending');
  await page.getByRole('button', { name: 'Hapus filter' }).click();
  await expect(page.locator('.count')).toContainText(`${formatNumber(cimahi.length, 'id')} sekolah.`);
});

test('a link to a school clears a filter that hides it, and an unknown number says so', async ({ page }) => {
  const kindergarten = cimahi.find(({ type }) => type === 'TK');

  await open(page, `/daerah/kota-cimahi/?jenjang=SMA&npsn=${kindergarten.npsn}`);
  await expect(openRow(page)).toContainText(kindergarten.name);
  await expect(page).toHaveURL(`/daerah/kota-cimahi/?npsn=${kindergarten.npsn}`);
  await open(page, '/daerah/kota-cimahi/?npsn=99999999');
  await expect(page.locator('.notice')).toContainText('tidak ada di sini');
});

test('a school says where its point comes from', async ({ page }) => {
  const near = cimahi.find(
    ({ position, npsn }) => position === 'district' && !osm.some((point) => point.npsn === npsn),
  );
  const none = cimahi.find(({ position, npsn }) => !position && !osm.some((point) => point.npsn === npsn));

  await open(page, `/daerah/kota-cimahi/?npsn=${near.npsn}`);
  await expect(details(page)).toContainText('bisa salah');
  await open(page, `/daerah/kota-cimahi/?npsn=${none.npsn}`);
  await expect(details(page)).toContainText('Tidak ada titik yang dapat dipercaya');
  await expect(details(page).getByRole('link', { name: 'Google Maps' })).toHaveCount(0);

  const jakarta = osm.find(({ village_code: code }) => code.startsWith('31.74'));

  const { slug } = regions.find(({ code }) => code === '31.74');

  await open(page, `/en/daerah/${slug}/?npsn=${jakarta.npsn}`);
  await expect(details(page)).toContainText('comes from OpenStreetMap');
  await expect(details(page).getByRole('link', { name: 'Google Maps' })).toHaveAttribute(
    'href',
    new RegExp(`${jakarta.lat},${jakarta.lng}`),
  );
});

test('more schools come with the button, and the language keeps the choices', async ({ page }) => {
  await open(page, '/daerah/kota-cimahi/?jenjang=paud');
  await expect(rowsOf(page)).toHaveCount(50);
  await page.getByRole('button', { name: /Tampilkan lagi/ }).click();
  await expect(rowsOf(page)).toHaveCount(100);
  await page.getByRole('link', { name: 'EN', exact: true }).click();
  await expect(page).toHaveURL('/en/daerah/kota-cimahi/?jenjang=paud');
  await expect(page.getByLabel('School type')).toHaveText('Preschool');
});

test('an open school stays in view in another order, and a link never shows thousands of rows', async ({ page }) => {
  const biggest = cimahi.toSorted((a, b) => b.students - a.students)[0];

  await open(page, '/daerah/kota-cimahi/');
  await page.getByRole('button', { name: biggest.name, exact: true }).click();
  await page.getByRole('button', { name: 'Sekolah', exact: true }).click();
  await expect(openRow(page)).toContainText(biggest.name);
  await expect(details(page)).toContainText(biggest.npsn);

  // The most students come first, so this one is far down.
  const last = bogor.findLast(({ students }) => !students);

  await open(page, `/daerah/kab-bogor/?npsn=${last.npsn}`);
  await expect(details(page)).toContainText(last.npsn);
  await expect(rowsOf(page)).toHaveCount(51);
});

test('a school with letters in its number opens from the search', async ({ page }) => {
  await open(page, '/');

  // One regency at a time, because all schools together take a lot of memory.
  let npsn;

  for (const { code } of regions) {
    npsn = schoolsOf(code).find((school) => /[A-Z]/.test(school.npsn))?.npsn;

    if (npsn) {
      break;
    }
  }

  await page.getByRole('searchbox').fill(npsn);
  await page.locator('.results a').click();
  await expect(details(page)).toContainText(npsn);
});

test('a wrong address opens the page as usual', async ({ page }) => {
  await open(page, '/?lihat=constructor&jenjang=toString&daerah=__proto__');
  await expect(page).toHaveURL('/');
  await expect(page.locator('.region-list > li')).toHaveCount(514);
  await open(page, '/daerah/kota-cimahi/?urut=__proto__&status=constructor&jenjang=valueOf');
  await expect(page).toHaveURL('/daerah/kota-cimahi/');
  await expect(rowsOf(page)).toHaveCount(50);
  // SLB is the only type of its level.
  await open(page, '/daerah/kota-cimahi/?jenjang=SLB');
  await expect(page).toHaveURL('/daerah/kota-cimahi/?jenjang=slb');
  await expect(page.getByLabel('Jenjang')).toHaveText('SLB');
});

test('the schools of the search before are never there to click', async ({ page }) => {
  let answer;
  const held = new Promise((resolve) => {
    answer = resolve;
  });

  await open(page, '/');
  await page.getByRole('searchbox').fill('melong cimahi');
  await expect(page.getByRole('link', { name: /MELONG/ }).first()).toBeVisible();
  await page.route('**/cari/*.json*', async (route) => {
    await held;
    await route.continue();
  });
  await page.getByRole('searchbox').fill('sman 3 bandung');
  await expect(page.getByRole('link', { name: /MELONG/ })).toHaveCount(0);
  answer();
  await expect(page.getByRole('link', { name: 'SMAN 3 BANDUNG' })).toBeVisible();
  await page.getByRole('searchbox').fill('---');
  await expect(page.locator('.results')).toHaveCount(0);
});

test('the other schools at the same point can be opened too', async ({ page }) => {
  const pointOf = ({ lat, lng }) => `${lat} ${lng}`;
  const [one, two] = Object.values(
    Object.groupBy(
      cimahi.filter(({ lat }) => lat),
      pointOf,
    ),
  ).find((schools) => schools.length === 2);

  await open(page, `/daerah/kota-cimahi/?npsn=${one.npsn}`);
  await details(page).getByRole('button', { name: two.name }).click();
  await expect(openRow(page)).toContainText(two.name);
});

test('a page says how many schools are behind the number of students', async ({ page }) => {
  const { slug, types } = regions
    .map((region) => ({ ...region, types: allStats().get(region.code) }))
    .find((region) => region.types.SD.withStudents < region.types.SD.schools);

  await open(page, `/daerah/${slug}/`);
  await expect(page.locator('.compared')).toContainText(`di ${formatNumber(types.SD.withStudents, 'id')} sekolah`);
  await expect(page.locator('.note')).toContainText(formatDate(MADRASAH_DATE, 'id'));
});

test('the lists of choices work without a mouse', async ({ page }) => {
  await open(page, '/daerah/kota-cimahi/');
  await checkSelect(page.getByLabel('Akreditasi'), 'Akreditasi');
});

test('no page is wider than a phone', async ({ page }) => {
  await page.setViewportSize(PHONE);

  for (const path of ['/', '/daerah/', '/daerah/kota-cimahi/', '/en/daerah/kab-bogor/', '/en/download/', '/sources/']) {
    await open(page, path);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), path).toBeLessThanOrEqual(0);
  }

  await open(page, '/daerah/kota-cimahi/');
  expect(
    await page.locator('.compared').evaluate((table) => table.scrollWidth - table.parentElement.clientWidth),
  ).toBeLessThanOrEqual(0);
});
