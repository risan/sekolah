import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  byNumber,
  chooseListed,
  cleanAddress,
  findPlace,
  guessPlace,
  hideDoubtful,
  isInside,
  mostCommon,
  nameKey,
  parseDistricts,
  parseRegister,
  parseSchoolPage,
  pickDetail,
  pickListed,
  readCsv,
  toCsv,
  toRow,
} from './schools.js';

const row = (...cells) => `<tr>${cells.map((cell) => `<td>${cell}</td>`).join('')}</tr>`;
const square = (from, to) => [
  [from, from],
  [to, from],
  [to, to],
  [from, to],
  [from, from],
];
const ring = { geometry: { type: 'Polygon', coordinates: [square(1, 9), square(4, 6)] } };
const middle = { geometry: { type: 'MultiPolygon', coordinates: [[square(4, 6)]] } };

test('reads the schools of a register page', () => {
  const school = row('1', '20224038', '<a href="/x">SD Melong</a>', 'SD', 'NEGERI', 'Jl. A &amp; B', 'Melong');
  const expected = [{ npsn: '20224038', name: 'SD Melong', type: 'SD', status: 'NEGERI', village: 'Melong' }];

  assert.deepEqual(parseRegister(`<p>Menampilkan 1 satuan pendidikan</p>${school}`), expected);
  assert.deepEqual(parseRegister(`<p>Menampilkan 1 sekolah</p>${school}`), expected);
});

test('refuses a register page that lost schools', () => {
  assert.throws(() => parseRegister('<p>Menampilkan 1.204 sekolah</p>'), /says 1.204 schools, but has 0/);
  assert.throws(() => parseRegister('<p>Just a moment...</p>'), /does not say/);
});

test('refuses an unknown status in a register page, and keeps no contacts', () => {
  const page = (status) =>
    `<p>Menampilkan 1 sekolah</p>${row('1', '1', 'SD A 081234567890', 'SD', status, 'Jl. A', 'Melong someone@example.com')}`;

  assert.deepEqual(parseRegister(page('SWASTA')), [
    { npsn: '1', name: 'SD A', type: 'SD', status: 'SWASTA', village: 'Melong' },
  ]);
  assert.throws(() => parseRegister(page('Negeri')), /the status "Negeri"/);
});

test('knows if a point is inside a village', () => {
  assert.equal(isInside(ring, 2, 2), true);
  assert.equal(isInside(ring, 5, 5), false);
  assert.equal(isInside(middle, 5, 5), true);
  assert.equal(isInside(middle, 107.45, 20), false);
});

test('compares names without prefix, case and spaces', () => {
  assert.equal(nameKey('Kec. Cimahi  Utara'), nameKey('CIMAHI UTARA'));
  assert.equal(nameKey('Kelapa Dua'), 'kelapadua');
});

test('takes phone numbers out of an address', () => {
  assert.equal(cleanAddress('JL. KERKOF 123 TELP.022-1234567 CIMAHI'), 'JL. KERKOF 123 CIMAHI');
  assert.equal(cleanAddress('Jl. Melati No. 10 081234567890'), 'Jl. Melati No. 10');
  assert.equal(cleanAddress('Jl. Raya No. 5 RT 01 RW 06, Cimahi 40534'), 'Jl. Raya No. 5 RT 01 RW 06, Cimahi 40534');
});

test('takes every kind of contact out of an address', () => {
  const clean = {
    'Jl. Siswa Telp. (0921). Kode Pos 97751': 'Jl. Siswa . Kode Pos 97751',
    'Jl. Banda No. 1, Telp, (0914) 21234 Masohi': 'Jl. Banda No. 1, Masohi',
    'JALAN NASIONAL TELPON (0655) 12345 KODE POS 23661': 'JALAN NASIONAL KODE POS 23661',
    'JL. RAUDHAH KM. 9 TELP. / FAX. (0761) 123456': 'JL. RAUDHAH KM. 9',
    'JL. GEREJA NO.9-9 Telp/Fax (0370) 12345/54321': 'JL. GEREJA NO.9-9',
    'GEBOG,KUDUS, 59354 TELP./FAX.(0291)123456': 'GEBOG,KUDUS, 59354',
    'KAB. SUMENEP 69491 TLHP. 1234567': 'KAB. SUMENEP 69491',
    'KODE POS 67151 (0343) 1234567': 'KODE POS 67151',
    'BLOK K.9 93231 (0401)-1234567': 'BLOK K.9 93231',
    'Jl. Petarani No. 9 (0422) 12345 Majene': 'Jl. Petarani No. 9 Majene',
    'Jl. Tuparev Telp/fax 0231 123456': 'Jl. Tuparev',
    'Desa Candi email:sdn.1-satu@example.com': 'Desa Candi',
    'BOJONEGORO, EMAIL : someone@YA': 'BOJONEGORO,',
    'Jl. Test 0812 3456 7890': 'Jl. Test',
    'Jl. Test +62 812-3456-7890 Cimahi': 'Jl. Test Cimahi',
    // These are not contacts.
    'BRIGJEND POL IMAM BACHRI HP NO. 100': 'BRIGJEND POL IMAM BACHRI HP NO. 100',
    'Jl. Merdeka 1234 RT.001 RW.002 12345': 'Jl. Merdeka 1234 RT.001 RW.002 12345',
  };

  for (const [address, expected] of Object.entries(clean)) {
    assert.equal(cleanAddress(address), expected);
  }
});

test('hides numbers that cannot be right', () => {
  const numbers = (type, students, classes, teachers) => {
    const row = { type, students, classes, teachers };
    const hidden = hideDoubtful(row).map(({ column, value }) => [column, value]);

    return [row.students, row.classes, row.teachers, hidden];
  };

  assert.deepEqual(numbers('SD', 1270, 15, 4), [
    '',
    '',
    4,
    [
      ['students', 1270],
      ['classes', 15],
    ],
  ]);
  assert.deepEqual(numbers('SMK', 1618, 36, 14), [1618, 36, '', [['teachers', 14]]]);
  assert.deepEqual(numbers('PKBM', 1618, 36, 14), [1618, 36, 14, []]);
  assert.deepEqual(numbers('SD', 251, 8, 10), [251, 8, 10, []]);
  assert.deepEqual(numbers('MI', '', '', ''), ['', '', '', []]);
});

test('hides the numbers of another semester', () => {
  const school = (semester) => ({ npsn: '1', type: 'SD', semester, students: 251, classes: 8, teachers: '' });
  const old = school('20252');

  assert.deepEqual(hideDoubtful(school('20261'), '20261'), []);
  assert.deepEqual(
    hideDoubtful(old, '20261').map(({ column, reason }) => [column, reason]),
    [
      ['students', 'from another semester'],
      ['classes', 'from another semester'],
    ],
  );
  assert.deepEqual([old.students, old.classes, old.teachers], ['', '', '']);
});

test('reads the districts of a register page, and refuses a page that misses one', () => {
  const page = (count) =>
    `<div>Total wilayah</div><div>${count}</div><a href="/satpen/dikdas/026701/3?status=all">Kec. Cimahi Selatan</a>` +
    '<a href="/satpen/paud/026702%20%20/3?jalur=all">Kec. Cimahi Tengah</a><a href="/satpen/dikdas/020000/1">x</a>';

  assert.deepEqual(parseDistricts(page(2)), [
    { code: '026701', name: 'Kec. Cimahi Selatan' },
    { code: '026702', name: 'Kec. Cimahi Tengah' },
  ]);
  assert.throws(() => parseDistricts(page(3)), /says 3 districts, but has 2/);
  assert.throws(() => parseDistricts('<h1>Try again later</h1>'), /undefined districts/);
});

test('reads from the page of a school if it is active', () => {
  const page = (status, activity) =>
    Object.entries({
      Nama: 'SD NEGERI 015',
      NPSN: '<a href="/x">30401402 ↗</a>',
      'Bentuk Pendidikan': 'SD',
      'Status Sekolah': 'NEGERI',
      'Status Satuan Pendidikan ODS': status,
      'Indikator Keaktifan ODS': activity,
      'Desa/Kelurahan': 'Sepinggan',
      Kecamatan: 'Kec. Balikpapan Selatan',
      'Kabupaten/Kota': 'Kota Balikpapan',
    })
      .map(([label, value]) => `<div class="detail-label">${label}</div><div class="detail-value">${value}</div>`)
      .join('');

  assert.deepEqual(parseSchoolPage(page('Aktif', 'Aktif'), '30401402'), {
    npsn: '30401402',
    name: 'SD NEGERI 015',
    type: 'SD',
    status: 'NEGERI',
    village: 'Sepinggan',
    district: 'Kec. Balikpapan Selatan',
    regency: 'Kota Balikpapan',
  });
  assert.equal(parseSchoolPage(page('Merger', 'Tidak Aktif'), '30401402'), null);
  assert.equal(parseSchoolPage(page('Merger', 'Aktif'), '30401402'), null);
  assert.equal(parseSchoolPage(page('Aktif', 'Tidak Aktif'), '30401402'), null);
  assert.throws(() => parseSchoolPage(page('Aktif', 'AKTIF'), '30401402'), /does not say/);
  assert.throws(() => parseSchoolPage(page('Aktif', 'Aktif'), '3040140'), /does not say/);
  assert.throws(
    () => parseSchoolPage(page('Aktif', 'Aktif').replace('Kota Balikpapan', ''), '30401402'),
    /not complete/,
  );
  assert.throws(() => parseSchoolPage(page('Aktif', 'Aktif'), '99999999'), /99999999 does not say/);
  assert.throws(() => parseSchoolPage('<h1>Try again later</h1>', '30401402'), /does not say/);
});

test('finds a place when only a number or the word for village differs', () => {
  const places = ['Baru Satu', 'Baru Dua', 'Sukamaju', 'Sukamaju', 'Panti'].map((name) => ({ name }));

  assert.equal(findPlace(places, 'Desa Baru Dua')?.name, 'Baru Dua');
  assert.equal(findPlace(places, 'Kelurahan Baru II')?.name, 'Baru Dua');
  assert.equal(findPlace(places, 'Nagari Panti')?.name, 'Panti');
  assert.equal(findPlace(places, 'Baru'), undefined);
  assert.equal(findPlace(places, 'Sukamaju'), undefined);
  assert.equal(findPlace(places, 'Pantai'), undefined);
});

test('guesses a place with a small spelling difference, but never between two', () => {
  const places = ['Ujong Mangki', 'Baru Satu', 'Baru Dua', 'Sukaraja', 'Sukaraya'].map((name) => ({ name }));

  assert.equal(guessPlace(places, 'UJUNG MANGKI')?.name, 'Ujong Mangki');
  assert.equal(guessPlace(places, 'Baru III'), undefined);
  assert.equal(guessPlace(places, 'Sukarama'), undefined);
});

test('knows the most common code', () => {
  assert.equal(mostCommon(['a', 'b', 'a']), 'a');
  assert.equal(mostCommon(['a', 'b']), undefined);
  assert.equal(mostCommon([]), undefined);
});

test('accepts the same school twice, but not two schools with one number', () => {
  const describe = ({ name }) => name;

  assert.equal(
    byNumber(
      [
        { npsn: '1', name: 'A' },
        { npsn: '1', name: 'A' },
        { npsn: '2', name: 'A' },
      ],
      describe,
    ).size,
    2,
  );
  assert.throws(
    () =>
      byNumber(
        [
          { npsn: '1', name: 'A' },
          { npsn: '1', name: 'B' },
        ],
        describe,
      ),
    /1 is two schools/,
  );
});

const registered = { name: 'SD Satu', type: 'SD', status: 'NEGERI', village: 'Melong', district: 'Kec. A' };
const listed = {
  npsn: '1',
  sekolah_id: 'x',
  nama: 'SD  Satu ',
  kecamatan: 'Kec. A',
  akreditasi: 'Tidak Terakreditasi',
};
const answer = {
  sekolah: [
    {
      npsn: '1',
      sekolah_id: 'x',
      semester_id: '20261',
      lintang: -6.9,
      bujur: 107.5,
      email: 'someone@example.com',
      nomor_telepon: '081234567890',
      website: 'someone@example.com',
    },
  ],
  rasio_siswa: [{ jml_pd: 251, jml_rombel: 8 }],
  ptk: [{ ptk_guru_l: 4, ptk_guru_p: 6 }],
};
const place = {
  district: { code: '32.77.01' },
  village: { code: '32.77.01.1001' },
  position: 'village',
  point: { lat: '-6.90000', lng: '107.50000' },
};

test('chooses between two listed schools by the name in the register', () => {
  const register = new Map([['1', { name: 'SD A' }]]);
  const one = { npsn: '1', nama: 'SD A', kecamatan: 'K', sekolah_id: 'x' };
  const other = { npsn: '1', nama: 'SDN A', kecamatan: 'K', sekolah_id: 'y' };

  assert.equal(chooseListed([one, other], register).get('1'), one);
  assert.equal(chooseListed([other, one], register).get('1'), one);
  // A single school keeps its name, and a closed school does not matter.
  assert.equal(chooseListed([other], register).get('1'), other);
  assert.equal(chooseListed([one, other], new Map()).size, 1);
  assert.equal(chooseListed([other, other], register).size, 0);
  assert.throws(() => chooseListed([one, { ...one, kecamatan: 'L' }], register), /1 is two schools/);
});

test('takes contacts out of a name, but keeps an unusual name', () => {
  const nama = (name) => pickListed({ ...listed, nama: name }).nama;

  assert.equal(nama('TK Satu 0812 3456 7890'), 'TK Satu');
  assert.equal(nama('TK Satu someone@example.com'), 'TK Satu');
  assert.equal(nama('SMP Islam 27@Cileungsi'), 'SMP Islam 27@Cileungsi');
  assert.equal(nama('SD NEGERI 0812'), 'SD NEGERI 0812');
});

test('leaves out an address of another district, and a placeholder', () => {
  const address = (alamat_jalan, kecamatan) =>
    toRow(
      { npsn: '1', registered: { ...registered, district: 'Kec. A' }, listed: { ...listed, alamat_jalan, kecamatan } },
      { position: '' },
    ).address;

  assert.equal(address('Jl. Satu', 'Kec. A '), 'Jl. Satu');
  assert.equal(address('Jl. Satu', 'Kec. B'), '');
  assert.equal(address('-', 'Kec. A'), '');
  assert.equal(address('Jl. diperbaiki Operator Sekolah', 'Kec. A'), '');
});

test('saves no contacts, and refuses the page of another school', () => {
  const saved = JSON.stringify([
    pickDetail(answer, listed),
    pickListed({ ...listed, alamat_jalan: 'Jl. A 081234567890', nama_dusun: '081234567890' }),
  ]);

  assert.doesNotMatch(saved, /@|0812/);
  assert.throws(() => pickDetail(answer, { ...listed, npsn: '2' }), /Asked for 2, but got 1/);
  assert.throws(() => pickDetail({ sekolah: [] }, listed), /got undefined/);

  for (const wrong of [
    { rasio_siswa: [{ jml_pd: '251', jml_rombel: 8 }] },
    { rasio_siswa: [{ jml_pd: 251, jml_rombel: -8 }] },
    { ptk: [{ ptk_guru_l: '4', ptk_guru_p: '6' }] },
  ]) {
    assert.throws(() => pickDetail({ ...answer, ...wrong }, listed), /is not a number of people or classes/);
  }

  const { semester_id: _, ...school } = answer.sekolah[0];

  assert.throws(() => pickDetail({ ...answer, sekolah: [school] }, listed), /in the semester ""/);
});

test('makes a row', () => {
  assert.deepEqual(toRow({ npsn: '1', registered, listed, detail: pickDetail(answer, listed) }, place), {
    npsn: '1',
    name: 'SD Satu',
    type: 'SD',
    status: 'public',
    district_code: '32.77.01',
    village_code: '32.77.01.1001',
    village: 'Melong',
    address: '',
    accreditation: '',
    students: 251,
    classes: 8,
    teachers: 10,
    semester: '20261',
    lat: '-6.90000',
    lng: '107.50000',
    position: 'village',
  });
});

test('leaves unknown numbers and a wrong position empty', () => {
  const detail = pickDetail({ ...answer, rasio_siswa: [{ jml_pd: 0, jml_rombel: 14 }], ptk: [] }, listed);
  const row = toRow({ npsn: '1', registered, listed, detail }, { ...place, position: '' });

  assert.deepEqual([row.students, row.classes, row.teachers, row.lat, row.lng], ['', '', '', '', '']);
});

test('keeps a school that only the register has', () => {
  const row = toRow({ npsn: '1', registered, listed: null, detail: null }, { position: '' });

  assert.deepEqual([row.name, row.village_code, row.students, row.lat], ['SD Satu', '', '', '']);
});

test('reads the CSV that it writes', () => {
  const rows = [{ name: 'SD "A", B', village: '', students: '3' }];

  assert.deepEqual(readCsv(toCsv(rows)), rows);
});

test('quotes a CSV value only when it must', () => {
  assert.equal(toCsv([{ name: 'SD "A", B', students: 3 }]), 'name,students\n"SD ""A"", B",3\n');
});

test('reads a file with Windows line ends and empty cells', () => {
  assert.deepEqual(readCsv('a,b,c\r\n,2,\r\n"x, ""y"" z",,3\r\n'), [
    { a: '', b: '2', c: '' },
    { a: 'x, "y" z', b: '', c: '3' },
  ]);
  assert.equal(toCsv([], ['a', 'b']), 'a,b\n');
});
