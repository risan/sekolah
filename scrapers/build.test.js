import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildDistrict, checkChange, checkOnce, findSemester, moveSchools, onlyOpen, summarize } from './build.js';

const box = (code, west, east) => ({
  properties: { c: code },
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [west, 0],
        [east, 0],
        [east, 1],
        [west, 1],
        [west, 0],
      ],
    ],
  },
});
const district = { code: 'D' };
const villages = [
  { code: 'D.1', name: 'Kerasaan' },
  { code: 'D.2', name: 'Pem Kerasaan Rejo' },
  { code: 'D.3', name: 'Melong' },
];
const borders = [box('D.1', 0, 1), box('D.2', 1, 2), box('D.3', 2, 3)];
const school = (npsn, village, lng, lat = 0.5) => ({
  npsn,
  registered: { name: npsn, type: 'SD', status: 'NEGERI', village, district: 'D' },
  listed: null,
  detail: { lat, lng },
});
const build = (...schools) =>
  Object.fromEntries(
    buildDistrict(schools, district, villages, borders).map((row) => [row.npsn, [row.village_code, row.position]]),
  );

test('says if a point is in the village, only in the district, or nowhere near', () => {
  assert.deepEqual(build(school('a', 'Melong', 2.5), school('b', 'Melong', 0.5), school('c', 'Melong', 9)), {
    a: ['D.3', 'village'],
    b: ['D.3', 'district'],
    c: ['D.3', ''],
  });
});

test('checks the point that is published, after rounding', () => {
  // 1.999996 is in D.2, but it is published as 2.00000, which is in D.3.
  assert.deepEqual(build(school('a', 'Melong', 1.999996), school('b', 'Pem Kerasaan Rejo', 1.999996, 0.6)), {
    a: ['D.3', 'village'],
    b: ['D.2', 'district'],
  });
});

test('accepts a guessed village only when most of its schools are in there', () => {
  assert.deepEqual(build(school('a', 'Kerasan', 0.5), school('b', 'Kerasan', 0.6), school('c', 'Kerasan', 1.5)).c, [
    'D.1',
    'district',
  ]);
  assert.deepEqual(build(school('a', 'Kerasan', 1.5), school('b', 'Kerasan', 1.6)).a, ['', 'district']);
  assert.deepEqual(build(school('a', 'Kerasan', 9)).a, ['', '']);
});

test('drops a point that schools of other villages have too', () => {
  const two = build(school('a', 'Melong', 2.5), school('b', 'Kerasaan', 2.5));
  const three = build(school('a', 'Melong', 2.5), school('b', 'Kerasaan', 2.5), school('c', 'Pem Kerasaan Rejo', 2.5));

  assert.deepEqual([two.a[1], two.b[1]], ['village', '']);
  assert.deepEqual([three.a[1], three.b[1], three.c[1]], ['', '', '']);
  assert.equal(build(school('a', 'Melong', 2.5), school('b', 'Melong', 2.5)).b[1], 'village');
});

test('leaves a total empty when no school has a number', () => {
  const row = { status: 'public', students: '', teachers: '' };
  const [mi, sd] = summarize({ code: 'R' }, [
    { ...row, type: 'MI' },
    { ...row, type: 'SD', students: 100 },
    { ...row, type: 'SD', students: 50, teachers: 9 },
  ]);

  assert.deepEqual([mi.schools, mi.with_students, mi.students, mi.with_teachers, mi.teachers], [1, 0, '', 0, '']);
  assert.deepEqual([sd.schools, sd.with_students, sd.students, sd.with_teachers, sd.teachers], [2, 2, 150, 1, 9]);
});

test('waits while the ministry moves to a new semester', () => {
  const semesters = (old, now) => [...Array(old).fill('20261'), ...Array(now).fill('20262')];

  assert.equal(findSemester(semesters(99, 1)), '20261');
  assert.equal(findSemester(semesters(2, 98)), '20262');
  assert.throws(() => findSemester(semesters(40, 60)), /Only 60.0% of the schools have numbers of semester 20262/);
  assert.throws(() => findSemester([]), /Wait a month/);
});

test('refuses an update that differs too much from the published data', () => {
  const row = { regency_code: '11.01', type: 'SD', schools: 200, with_students: 200, students: 40000, teachers: 3000 };
  // As a CSV gives it: every number is a text.
  const before = Array.from({ length: 50 }, (_, index) => ({ ...row, regency_code: `11.${index}`, students: '40000' }));
  const change = (index, values) => before.map((old, other) => (other === index ? { ...old, ...values } : old));

  checkChange(before, change(3, { schools: 205, students: 41000 }));
  assert.throws(() => checkChange(before, change(3, { students: 20000 })), /11.3: 40000 students became 20000/);
  assert.throws(() => checkChange(before, before.slice(1)), /11.0: 200 schools became 0/);
  assert.throws(
    () =>
      checkChange(
        before,
        before.map((old) => ({ ...old, with_students: 190, students: 37000 })),
      ),
    /SD: 10000 with_students became 9500\nSD: 2000000 students became 1850000/,
  );
});

test('refuses a school that is in two regencies', () => {
  const seen = new Set();

  checkOnce(['1', '2'], seen);
  assert.throws(() => checkOnce(['3', '2'], seen), /2 is there twice/);
});

test('moves a school to the regency of the register, with its numbers', () => {
  const kota = { name: 'Kota Kupang' };
  const kab = { name: 'Kab. Kupang' };
  const page = { village: 'Manusak', regency: 'Kab. Kupang' };
  const inList = { npsn: '1', registered: page, listed: { nama: 'SNT' }, detail: { students: 197 } };
  const inRegister = { npsn: '1', registered: { village: 'Manusak' }, listed: null, detail: null };
  const other = { npsn: '2', registered: { village: 'Oebobo', regency: 'Kota Kupang' } };

  assert.deepEqual(moveSchools([inList, other], kota, [inList]), [other]);
  assert.deepEqual(moveSchools([], kab, [inList]), [inList]);
  assert.deepEqual(moveSchools([inRegister], kab, [inList]), [{ ...inList, registered: inRegister.registered }]);
  assert.throws(() => moveSchools([], kab, [inList, inList]), /1 is two schools/);
  assert.throws(() => moveSchools([{ ...inRegister, registered: { name: 'B' } }], kab, [inList]), /1 is two schools/);
});

test('refuses a download that does not know which schools are closed', () => {
  const open = { registered: { name: 'A' }, closed: false };

  assert.deepEqual(onlyOpen([open, { registered: null, closed: true }], '11.01'), [open]);
  assert.throws(() => onlyOpen([open, { registered: null }], '11.01'), /11.01.ndjson.gz is from an old version/);
});
