import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toRows } from './madrasah.js';

const regencies = Array.from({ length: 100 }, (_, index) => `11.${String(index).padStart(2, '0')}`);
const answer = regencies.map((code) => ({
  kode_kab: code.replace('.', ''),
  total: 5,
  created_at: '2025-12-16 10:00:00',
}));
const old = new Map([['99.01', '11.07']]);

test('keeps a missing regency empty and follows a new code', () => {
  const ra = answer.toSpliced(7, 1, { ...answer[7], kode_kab: '9901', total: 8 }).toSpliced(3, 1);
  const rows = toRows({ ra, mi: answer }, regencies, old);

  assert.deepEqual([rows[3].ra, rows[3].mi, rows[7].ra], ['', 5, 8]);
  assert.equal(rows[3].date, '2025-12-16');
});

test('refuses an incomplete or mixed answer', () => {
  const later = answer.with(0, { ...answer[0], created_at: '2026-06-01 10:00:00' });

  assert.throws(() => toRows({ ra: answer, mi: [] }, regencies, old), /mi has only 0 of 100/);
  assert.throws(() => toRows({ ra: [...answer, answer[0]] }, regencies, old), /11.00 has two numbers/);
  assert.throws(() => toRows({ ra: answer.with(0, { ...answer[0], total: null }) }, regencies, old), /no number/);
  assert.throws(() => toRows({ ra: answer, mi: later }, regencies, old), /different dates/);
});
