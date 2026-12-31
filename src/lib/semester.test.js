import assert from 'node:assert/strict';
import test from 'node:test';
import { semesterName } from './semester.js';

test('names both semesters of a school year', () => {
  assert.equal(semesterName('en', '20261'), 'First semester of 2026/2027');
  assert.equal(semesterName('id', '20262'), 'Semester genap 2026/2027');
});
