import assert from 'node:assert/strict';
import test from 'node:test';
import { cardJson } from './card.js';
import { allStats, regions, schoolsOf } from './data.js';
import { formatRatio } from './format.js';

const { SD } = allStats().get('32.77');

test('the card on Wilayah ID has ready texts', () => {
  const region = regions.find(({ slug }) => slug === 'kota-cimahi');
  const card = cardJson(region, allStats().get(region.code));

  assert.equal(card.url.en, 'https://sekolah.datatins.com/en/daerah/kota-cimahi/');
  assert.equal(card.figures[0].value.id, new Intl.NumberFormat('id').format(schoolsOf(region.code).length));
  assert.deepEqual(card.figures[1], {
    label: { id: 'Siswa per kelas di SD', en: 'Students per class in primary school' },
    value: { id: formatRatio(SD.perClass, 'id'), en: formatRatio(SD.perClass, 'en') },
  });
});
