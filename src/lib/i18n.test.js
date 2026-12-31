import assert from 'node:assert/strict';
import test from 'node:test';
import { localizeHref, unlocalizedPath } from './i18n.js';

test('only the pages have an English address', () => {
  assert.equal(localizeHref('/daerah/kota-bandung/?npsn=1', 'en'), '/en/daerah/kota-bandung/?npsn=1');
  assert.equal(localizeHref('/csv/32.77.csv', 'en'), '/csv/32.77.csv');
  assert.equal(localizeHref('/sources/', 'id'), '/sources/');
  assert.equal(unlocalizedPath('/en/daerah/'), '/daerah/');
});
