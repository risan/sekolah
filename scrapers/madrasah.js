// Collects the number of madrasah and their students in each regency from the Ministry of Religious Affairs.
import { readFileSync } from 'node:fs';
import { writeWhole } from './files.js';
import { readCsv, toCsv } from './schools.js';

const API = 'https://satudata.kemenag.go.id/api-datadev/sebaran/datapeta';
const MODULES = { ra: 'RA1', mi: 'MI1', mts: 'MTs1', ma: 'MA1', students: 'SISWAISLAM1' };
// Some regencies have no madrasah of a type, but never this many: then the answer is incomplete.
const MOST_MISSING = 60;

/** One row for each regency, from the answers of the ministry by column. */
export function toRows(answers, regencies, newCodes) {
  const rows = new Map(
    regencies.map((code) => [code, { regency_code: code, ra: '', mi: '', mts: '', ma: '', students: '', date: '' }]),
  );
  const dates = new Set();

  for (const [column, data] of Object.entries(answers)) {
    if (data.length < regencies.length - MOST_MISSING) {
      throw new Error(`${column} has only ${data.length} of ${regencies.length} regencies`);
    }

    for (const { kode_kab, total, created_at } of data) {
      const written = `${kode_kab.slice(0, 2)}.${kode_kab.slice(2)}`;
      const row = rows.get(written) ?? rows.get(newCodes.get(written));

      if (!row) {
        throw new Error(`No regency has the code ${written}`);
      }

      if (row[column] !== '') {
        throw new Error(`${row.regency_code} has two numbers for ${column}`);
      }

      if (!Number.isInteger(total)) {
        throw new Error(`${row.regency_code} has no number for ${column}`);
      }

      row[column] = total;

      if (created_at) {
        row.date = created_at.slice(0, 10);
        dates.add(row.date);
      }
    }
  }

  if (dates.size !== 1) {
    throw new Error(`The numbers have different dates: ${[...dates].join(', ')}`);
  }

  return [...rows.values()];
}

async function fetchModule(id) {
  const response = await fetch(`${API}?modul_id=${id}`, {
    headers: { 'User-Agent': 'sekolah-data/1.0' },
    signal: AbortSignal.timeout(60_000),
  });

  if (!response.ok) {
    throw new Error(`${id}: status ${response.status}`);
  }

  return (await response.json()).data;
}

if (import.meta.main) {
  const answers = {};

  for (const [column, id] of Object.entries(MODULES)) {
    answers[column] = await fetchModule(id);
  }

  // The ministry still uses the codes from before Papua was split. Wilayah ID knows what they became.
  const changes = readCsv(readFileSync('../wilayah-id/data/code-changes.csv', 'utf8'));
  const rows = toRows(
    answers,
    readCsv(readFileSync('data/regencies.csv', 'utf8')).map(({ code }) => code),
    new Map(changes.map((change) => [change.old_code, change.new_code])),
  );

  writeWhole('data/madrasah.csv', toCsv(rows));
  console.log(`${rows.length} regencies`);
}
