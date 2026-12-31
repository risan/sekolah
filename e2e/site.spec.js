import { readFileSync } from 'node:fs';
import { parseCsv } from '../src/lib/csv.js';
import { allStats, regions } from '../src/lib/data.js';
import { formatNumber, formatRatio } from '../src/lib/format.js';
import { checkSelect, choose, expect, PHONE, test } from './fixtures.js';

const cimahi = parseCsv(readFileSync('data/schools/32.77.csv', 'utf8'));
const osm = parseCsv(readFileSync('data/osm-positions.csv', 'utf8'));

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
  await page.route('**/cari/index.json', (route) => route.abort(), { times: 2 });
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
  await expect(details(page)).toContainText('mungkin salah');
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
