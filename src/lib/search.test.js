import assert from 'node:assert/strict';
import test from 'node:test';
import { buildIndex, findSchools, wordsOf } from './search.js';

const regions = [
  { code: '32.73', name: 'Kota Bandung' },
  { code: '32.04', name: 'Kab. Bandung' },
  { code: '32.17', name: 'Kab. Bandung Barat' },
  { code: '32.77', name: 'Kota Cimahi' },
];
const schools = [
  ['20219001', 'SMAN 3 BANDUNG', 'SMA', '32.73'],
  ['20219002', 'SMA NEGERI 3', 'SMA', '32.73'],
  ['20219003', 'SMA NEGERI 13', 'SMA', '32.73'],
  ['20219004', 'SMP BANDUNG RAYA', 'SMP', '32.77'],
  ['20219005', 'SDN 01 MELONG ASIH', 'SD', '32.77'],
  ['20219006', 'SD NEGERI MELATI', 'SD', '32.77'],
  ['P9999001', "TK AL-MU'MIN", 'TK', '32.04'],
];

function setUp(options) {
  const { files, common } = buildIndex(
    schools.map(([npsn, name]) => ({ npsn, name })),
    options,
  );
  const loaded = [];
  const load = async (file) => {
    loaded.push(file);

    return file.startsWith('daerah/')
      ? schools.filter(([, , , code]) => file.endsWith(code))
      : files.get(file).map((index) => schools[index]);
  };
  const sizes = Object.fromEntries([...files].map(([start, indexes]) => [start, indexes.length]));
  const find = async (text) => {
    const { schools: found, ...rest } = await findSchools(text, { sizes, common }, regions, load);

    return { found: found.map(({ npsn }) => npsn.at(-1)).join(''), ...rest };
  };

  return { find, loaded, sizes, common };
}

test('reads the ways to write one name the same', () => {
  assert.deepEqual(wordsOf('SDN 01 Melong'), wordsOf('SD Negeri 1 MELONG'));
  assert.deepEqual(wordsOf('SMAN3 Bandung'), ['sma', 'negeri', '3', 'bandung']);
  assert.deepEqual(wordsOf("TK Al-Mu'min"), ['tk', 'al', 'mumin']);
});

test('finds a school by its name, its number and its region', async () => {
  const { find } = setUp();

  assert.equal((await find('melong')).found, '5');
  assert.equal((await find('sdn melong')).found, '5');
  assert.equal((await find('20219005')).found, '5');
  assert.equal((await find('p9999001')).found, '1');
  assert.equal((await find("al mu'min")).found, '1');
  // The second one only has its city in the region.
  assert.equal((await find('sman 3 bandung')).found, '21');
  assert.equal((await find('melong cimahi')).found, '5');
  assert.equal((await find('melong bandung')).found, '');
  assert.equal((await find('zzz')).found, '');
});

test('the official name of a region does not hide its schools', async () => {
  const { find } = setUp({ tooMany: 2 });

  for (const text of ['sman 3 kota bandung', 'kota bandung sman 3']) {
    assert.deepEqual(await find(text), { found: '21', needsMore: false });
  }

  assert.equal((await find('melong kota cimahi')).found, '5');
  assert.equal((await find('tk al mumin kabupaten bandung')).found, '1');
  assert.equal((await find('tk al mumin kota')).found, '');
});

test('asks for more when a search fits too many schools', async () => {
  const { find, loaded } = setUp({ tooMany: 2 });

  assert.equal((await find('')).needsMore, false);

  // "neger" is not finished: "negeri" is in no file.
  for (const text of ['sd 1', 'negeri', 'neger', 'sd neger']) {
    assert.deepEqual(await find(text), { found: '', needsMore: true });
  }

  assert.deepEqual(loaded, []);
  assert.equal((await find('neger melong')).found, '5');
});

test('finds the start of a word in all files that it was split into', async () => {
  const { find, sizes } = setUp({ most: 1 });

  assert.ok('melo' in sizes || 'mela' in sizes);
  assert.equal((await find('melong')).found, '5');
  assert.equal((await find('melati')).found, '6');
  assert.equal((await find('mel')).found, '65');
  assert.deepEqual(await find('constructor'), { found: '', needsMore: false });
});
