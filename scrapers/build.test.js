import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { buildDistrict, checkChange, checkOnce, findSemester, moveSchools, onlyOpen, summarize } from './build.js';
import { readCsv } from './schools.js';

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
  const published = '20261';
  const semesters = (old, now) => [...Array(old).fill('20261'), ...Array(now).fill('20262')];

  assert.equal(findSemester(semesters(99, 1), published), '20261');
  assert.equal(findSemester(semesters(2, 98), published), '20262');
  assert.throws(
    () => findSemester(semesters(40, 60), published),
    /Only 60.0% of the schools have numbers of semester 20262/,
  );

  for (const wrong of ['', '20263', '2026-1', '20252', '20281']) {
    assert.throws(() => findSemester(Array(9).fill(wrong), published), /the published ones of 20261/);
  }

  assert.throws(() => findSemester([], published), /the published ones of 20261/);
});

test('refuses an update that differs too much from the published data', () => {
  // As the CSV gives them: every number is a text.
  const before = readCsv(readFileSync('data/summary.csv', 'utf8'));
  const change = (isIn, values) => before.map((row) => (isIn(row) ? { ...row, ...values(row) } : row));
  const isSmallTown = ({ regency_code: code, type }) => code === '11.01' && type === 'SMK';
  const none = () => ({ with_students: 0, students: '', classes: '', with_teachers: 0, teachers: '' });

  checkChange(before, before);
  checkChange(
    before,
    change(
      () => true,
      ({ students, teachers }) => ({ students: students * 1.01, teachers: teachers * 0.99 }),
    ),
  );

  for (const [after, problem] of [
    [change(({ type }) => type === 'TK', none), /TK: \d+ students became 0/],
    [change(isSmallTown, none), /11.01 SMK: \d+ students became 0/],
    [
      change(
        () => true,
        () => ({ public: 0 }),
      ),
      /Indonesia: \d+ public became 0/,
    ],
    [
      change(
        () => true,
        () => ({ with_accreditation: 0 }),
      ),
      /Indonesia: \d+ with_accreditation became 0/,
    ],
    [
      change(
        ({ type }) => type === 'SD',
        ({ classes }) => ({ classes: classes * 1.2 }),
      ),
      /SD: \d+ classes became/,
    ],
    [before.filter(({ regency_code: code }) => code !== '32.77'), /32.77 SD: \d+ schools became 0/],
  ]) {
    assert.throws(() => checkChange(before, after), problem);
  }
});

test('allows only small changes in a small group', () => {
  const summary = (small, large = {}) => {
    const row = { regency_code: '11.01', type: 'SD', schools: 9000, with_students: 9000, students: 1e6, classes: 1e5 };
    const rest = { with_teachers: 9000, teachers: 1e5 };

    return [
      { ...row, ...rest, ...large },
      { ...row, regency_code: '11.02', type: 'KB', schools: 20, with_students: 0, students: 0, classes: 0, ...small },
    ].map((each) => ({ ...each, with_teachers: each.with_teachers ?? 0, teachers: each.teachers ?? 0 }));
  };
  const problemsOf = (before, after) => {
    try {
      checkChange(before, after);

      return [];
    } catch (error) {
      return error.message.split('\n').slice(1, -1);
    }
  };
  const students = (count) => summary({ with_students: 1, students: count });
  const teachers = (count) => summary({ with_teachers: count ? 1 : 0, teachers: count });

  // 300 students, or a fifth, or five average schools.
  assert.deepEqual(problemsOf(students(7), students(46)), []);
  assert.deepEqual(problemsOf(students(7), students(307)), ['KB: 7 students became 307']);
  assert.deepEqual(problemsOf(students(7), students(308)), [
    'KB: 7 students became 308',
    '11.02 KB: 7 students became 308',
  ]);
  // The teachers count in schools with teachers, also when no school has students.
  assert.deepEqual(problemsOf(teachers(2), teachers(0)), []);
  assert.deepEqual(problemsOf(teachers(2), teachers(1900)), [
    'KB: 2 teachers became 1900',
    '11.02 KB: 2 teachers became 1900',
  ]);
  // 10% of a type, which is less than 2% of the country here.
  const type = (count) => summary({ schools: 400, with_students: 400, students: count });

  assert.deepEqual(problemsOf(type(10_000), type(10_900)), []);
  assert.deepEqual(problemsOf(type(10_000), type(11_100)), ['KB: 10000 students became 11100']);
  assert.deepEqual(problemsOf(summary({}), summary({}, { students: 1.03e6 })), [
    'Indonesia: 1000000 students became 1030000',
  ]);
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
