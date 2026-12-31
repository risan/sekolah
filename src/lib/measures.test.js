import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parseCsv } from './csv.js';
import { levelOf } from './levels.js';
import { ranksOf, statsOf } from './measures.js';

const school = (more) => ({ status: 'public', students: '', classes: '', teachers: '', accreditation: '', ...more });

test('a ratio counts only the schools that have both numbers', () => {
  const stats = statsOf([
    school({ students: '100', classes: '4', teachers: '10', accreditation: 'A' }),
    school({ students: '300', classes: '', teachers: '15', accreditation: 'B', status: 'private' }),
    school({ teachers: '50' }),
    school({ students: '80', classes: '4', teachers: '' }),
  ]);

  assert.deepEqual(stats, {
    schools: 4,
    public: 3,
    withStudents: 3,
    students: 480,
    perClass: 22.5,
    perTeacher: 16,
    gradeA: 50,
    private: 25,
  });
});

test('without numbers there is no ratio, and not a zero', () => {
  const { students, perClass, perTeacher, gradeA } = statsOf([school()]);

  assert.deepEqual([students, perClass, perTeacher, gradeA], [null, null, null, null]);
});

test('equal values share a place', () => {
  assert.deepEqual(ranksOf([9, 7, 7, 4]), [1, 2, 2, 4]);
});

test('every type of the data has a level', () => {
  const types = new Set(parseCsv(readFileSync('data/summary.csv', 'utf8')).map(({ type }) => type));

  assert.deepEqual(
    [...types].filter((type) => !levelOf(type)),
    [],
  );
});
