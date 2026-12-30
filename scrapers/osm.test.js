import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkMatches, matchSchools, parseOsm, readName, toOsmRows } from './osm.js';

test('keeps only the name and the point of an answer, and refuses half an answer', () => {
  const osm3s = { timestamp_osm_base: '2026-12-31T00:00:00Z' };
  const elements = [
    { type: 'node', id: 1, lat: -6.9, lon: 107.5, tags: { name: 'SDN 1', phone: '0812' } },
    { type: 'way', id: 2, center: { lat: -6.8, lon: 107.6 }, tags: { name: 'SDN 2 0812 3456 7890 a@example.org' } },
  ];

  assert.deepEqual(parseOsm({ osm3s, elements }), {
    date: '2026-12-31T00:00:00Z',
    schools: [
      { id: 'node/1', name: 'SDN 1', lat: -6.9, lng: 107.5 },
      { id: 'way/2', name: 'SDN 2', lat: -6.8, lng: 107.6 },
    ],
  });
  assert.throws(() => parseOsm({ osm3s, elements, remark: 'runtime error: Query timed out' }), /timed out/);
  assert.throws(() => parseOsm({ osm3s, elements: [] }), /no schools/);
});

test('reads two ways to write one name the same, and other schools differently', () => {
  const key = (name) => {
    const { type, rest } = readName(name);

    return `${type} ${rest}`;
  };
  const same = [
    ['SDN 01 MELONG', 'SD Negeri Melong 1', 'sd 1 melong'],
    ['SMAN 1 SELEMADEG', 'Sekolah Menengah Atas Negeri 1 Selemadeg', 'sma 1 selemadeg'],
    ['MTSN 36 JAKARTA', 'MTs Negeri 36 Jakarta', 'mts 36 jakarta'],
    ['TK EL-BINA', 'Taman Kanak-Kanak El Bina', 'tk bina el'],
    ['SLBN TANAH MAS', 'Sekolah Luar Biasa Negeri Tanah Mas', 'slb mas tanah'],
  ];

  same.forEach(([a, b, expected]) => assert.deepEqual([key(a), key(b)], [expected, expected]));
  assert.notEqual(key('SDN Melong 1'), key('SDN Melong 2'));
  assert.notEqual(key('SMP Melong 1'), key('SMA Melong 1'));
  assert.equal(readName('Pondok Melong'), null);
  assert.equal(readName('SD Negeri'), null);
});

test('reads the status only when the name has it', () => {
  const status = (name) => readName(name).status;

  assert.deepEqual(['MTSN A', 'SDN1 A', 'SMP N 1 A', 'SD Negeri A'].map(status), Array(4).fill('public'));
  assert.deepEqual(['MTSS A', 'SD Swasta A'].map(status), ['private', 'private']);
  assert.deepEqual(['SD Tanah Mas', "TK Al-Mu'min"].map(status), ['', '']);
});

const row = (npsn, name, more) => ({
  npsn,
  name,
  status: 'public',
  district_code: '32.77.01',
  village_code: '32.77.01.1001',
  position: '',
  ...more,
});
const point = (id, name, more) => ({
  id,
  read: readName(name),
  lat: -6.9,
  lng: 107.5,
  village: '32.77.01.1001',
  ...more,
});
const match = (rows, points) =>
  matchSchools(rows, points, ({ village, lat, lng }) => (village ? { lat, lng, code: village } : null)).map(
    (found) => `${found.row.npsn} ${found.point.id}`,
  );

test('takes a point only for the one school with that name in the district, and in its village', () => {
  const school = row('1', 'SDN Melong 1');
  const found = point('node/1', 'SD Negeri 01 Melong');
  const near = point('way/2', 'SDN Melong 1', { lat: -6.901 });

  assert.deepEqual(match([school], [found]), ['1 node/1']);
  assert.deepEqual(match([school], [point('node/1', 'SD Melong 1')]), ['1 node/1']);
  assert.deepEqual(match([school], [found, near]), []);
  assert.deepEqual(match([school], [near, found]), []);
  assert.deepEqual(match([school], [found, { ...near, village: '32.77.01.1002' }]), []);
  assert.deepEqual(match([school, row('2', 'SD Melong 1', { village_code: '' })], [found]), []);
  assert.deepEqual(match([school], [{ ...found, village: '32.77.01.1002' }]), []);
  assert.deepEqual(match([school], [{ ...found, village: '32.77.02.1001' }]), []);
  assert.deepEqual(match([school], [{ ...found, village: null }]), []);
  assert.deepEqual(match([school], [point('node/1', 'SD Swasta Melong 1')]), []);
  assert.deepEqual(match([row('1', 'MTSS Melong', { status: 'private' })], [point('node/1', 'MTsN Melong')]), []);
  assert.deepEqual(match([row('3', 'Pondok')], [point('node/3', 'Pondok')]), []);
});

test('takes "PAUD" as a word for every preschool', () => {
  const [kb, tk, paud] = [row('1', 'KB Juara'), row('2', 'TK Juara'), row('3', 'PAUD Juara')];

  assert.deepEqual(match([kb], [point('node/1', 'PAUD Juara')]), []);
  assert.deepEqual(match([kb, tk], [point('node/1', 'KB Juara'), point('node/2', 'TK Juara')]), [
    '1 node/1',
    '2 node/2',
  ]);
  assert.deepEqual(match([paud], [point('node/3', 'PAUD Juara')]), ['3 node/3']);
  assert.deepEqual(match([paud, tk], [point('node/3', 'PAUD Juara')]), []);
  assert.deepEqual(match([tk], [point('node/2', 'TK Juara'), point('node/3', 'PAUD Juara')]), []);
});

test('gives a point to the schools without one, or with one that is only in the district', () => {
  const found = ['', 'district', 'village'].map((position, index) => ({
    row: row(String(index), 'A', { position }),
    point: { id: 'node/1', name: 'A', lat: '-6.90000', lng: '107.50000' },
  }));

  assert.deepEqual(
    toOsmRows(found).map(({ npsn }) => npsn),
    ['0', '1'],
  );
  assert.deepEqual(Object.keys(toOsmRows(found)[0]), ['npsn', 'village_code', 'lat', 'lng', 'osm_id']);
});

test('refuses matches that are far from the known points', () => {
  const known = (lat) => ({
    row: row('1', 'A', { position: 'village', lat: '-6.90000', lng: '107.50000' }),
    point: { lat, lng: '107.50000' },
  });

  assert.deepEqual(checkMatches([known('-6.90100')]), { compared: 1, within500m: '100.0%' });
  assert.throws(() => checkMatches([known('-6.90100'), known('-6.91000')]), /Only 50.0%/);
  assert.throws(() => checkMatches([]), /Only NaN%/);
});
