import assert from 'node:assert/strict';
import { test } from 'node:test';
import { collect } from './download.js';

const field = (label, value) => `<div class="detail-label">${label}</div><div class="detail-value">${value}</div>`;
const page = (npsn, name, status) =>
  field('Nama', name) +
  field('NPSN', npsn) +
  field('Bentuk Pendidikan', 'Sekolah Rakyat') +
  field('Status Sekolah', 'NEGERI') +
  field('Status Satuan Pendidikan ODS', status) +
  field('Indikator Keaktifan ODS', status === 'Aktif' ? 'Aktif' : 'Tidak Aktif') +
  field('Desa/Kelurahan', 'Melong') +
  field('Kecamatan', 'Kec. A') +
  field('Kabupaten/Kota', 'Kota X');
const listed = (npsn, nama, sekolah_id = npsn, bentuk_pendidikan = 'SD') => ({
  npsn,
  nama,
  sekolah_id,
  bentuk_pendidikan,
  kabupaten: 'Kota X',
  kecamatan: 'Kec. A',
});

test('collects the schools of the district pages and the open ones that these pages leave out', async (t) => {
  const list = [
    listed('11', 'SD Satu'),
    listed('12', 'SR Dua (old)', '2-old'),
    listed('12', 'SR Dua'),
    listed('13', 'SD Tiga'),
    listed('14', 'Akademi', '14', 'Akademi Komunitas'),
  ];
  const answers = {
    'cari-sekolah': () => JSON.stringify({ status_code: 200, total: list.length, data: list }),
    'full-detail': (id) =>
      JSON.stringify({
        data: {
          sekolah: [{ npsn: id, sekolah_id: id, semester_id: '20261' }],
          rasio_siswa: [{ jml_pd: 100 + Number(id) }],
        },
      }),
    detail: (npsn) => (npsn === '12' ? page('12', 'SR Dua', 'Aktif') : page('13', 'SD Tiga', 'Merger')),
    2: () => '<p>Total wilayah 1</p><a href="/satpen/x/D1/3">Kec. A</a>',
    3: (district, level) =>
      level === 'dikdas'
        ? '<p>Menampilkan 1 sekolah</p><tr><td>1</td><td>11</td><td>SD Satu</td><td>SD</td><td>NEGERI</td><td></td><td>Melong</td></tr>'
        : '<p>Menampilkan 0 sekolah</p>',
  };

  t.mock.method(globalThis, 'fetch', async (url) => {
    const [last, before, level] = url.split('/').toReversed();
    const answer = answers[last] ? answers[last](before, level) : answers[before](last);

    return new Response(answer);
  });

  const schools = await collect({ code: '00.00', name: 'Kota X', register_code: 'R' });

  assert.deepEqual(
    schools.map(({ npsn, registered, closed, detail }) => [npsn, registered?.name, closed, detail?.students]),
    [
      ['11', 'SD Satu', false, 111],
      ['12', 'SR Dua', false, 112],
      ['13', undefined, true, undefined],
    ],
  );
});
