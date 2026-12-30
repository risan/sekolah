import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanAddress, nameKey, parseRegister, toCsv, toRow, villageAt } from './schools.js';

const row = (...cells) => `<tr>${cells.map((cell) => `<td>${cell}</td>`).join('')}</tr>`;
const square = (from, to) => [
  [from, from],
  [to, from],
  [to, to],
  [from, to],
  [from, from],
];
const villages = [
  { properties: { c: 'ring' }, geometry: { type: 'Polygon', coordinates: [square(1, 9), square(4, 6)] } },
  { properties: { c: 'middle' }, geometry: { type: 'MultiPolygon', coordinates: [[square(4, 6)]] } },
];

test('reads the schools of a register page', () => {
  const school = row('1', '20224038', '<a href="/x">SD Melong</a>', 'SD', 'NEGERI', 'Jl. A &amp; B', 'Melong');
  const expected = [{ npsn: '20224038', type: 'SD', status: 'NEGERI', village: 'Melong' }];

  assert.deepEqual(parseRegister(`<p>Menampilkan 1 satuan pendidikan</p>${school}`), expected);
  assert.deepEqual(parseRegister(`<p>Menampilkan 1 sekolah</p>${school}`), expected);
});

test('refuses a register page that lost schools', () => {
  assert.throws(() => parseRegister('<p>Menampilkan 1.204 sekolah</p>'), /says 1.204 schools, but has 0/);
  assert.throws(() => parseRegister('<p>Just a moment...</p>'), /does not say/);
});

test('finds the village around a point', () => {
  assert.equal(villageAt(villages, 2, 2), 'ring');
  assert.equal(villageAt(villages, 5, 5), 'middle');
  assert.equal(villageAt(villages, 107.45, 20), undefined);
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

const listed = { npsn: '1', nama: 'SD  Satu ', akreditasi: 'Tidak Terakreditasi', alamat_jalan: null };
const registered = { type: 'SD', status: 'NEGERI' };
const position = { semester_id: '20261', lintang: 5, bujur: 5, email: 'someone@example.com' };

test('makes a row, without contact details', () => {
  const detail = {
    sekolah: [position],
    rasio_siswa: [{ jml_pd: 251, jml_rombel: 8 }],
    ptk: [{ ptk_guru_l: 3, ptk_guru_p: 7 }],
  };

  assert.deepEqual(toRow({ listed, detail, registered, village: 'middle', villages }), {
    npsn: '1',
    name: 'SD Satu',
    type: 'SD',
    status: 'public',
    village_code: 'middle',
    address: '',
    accreditation: '',
    students: 251,
    classes: 8,
    teachers: 10,
    semester: '20261',
    lat: '5.00000',
    lng: '5.00000',
  });
});

test('leaves unknown numbers and a position in another village empty', () => {
  const detail = { sekolah: [position], rasio_siswa: [], ptk: [] };
  const { students, classes, teachers, lat, lng } = toRow({ listed, detail, registered, village: 'ring', villages });

  assert.deepEqual([students, classes, teachers, lat, lng], ['', '', '', '', '']);
});

test('quotes a CSV value only when it must', () => {
  assert.equal(toCsv([{ name: 'SD "A", B', students: 3 }]), 'name,students\n"SD ""A"", B",3\n');
});
