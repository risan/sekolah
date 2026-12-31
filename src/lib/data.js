// The regions and their schools, at build time.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parseCsv } from './csv.js';
import { COMPARED } from './levels.js';
import { statsOf } from './measures.js';

export const DATA_DIR = path.resolve('data');
const read = (file) => parseCsv(readFileSync(path.join(DATA_DIR, file), 'utf8'));
const namesOf = (file) => new Map(read(file).map(({ code, name }) => [code, name]));

const provinces = namesOf('provinces.csv');

export const regions = read('regencies.csv').map(({ code, name }) => ({
  code,
  name,
  slug: name.toLowerCase().replaceAll(/[^a-z]+/g, '-'),
  provinceCode: code.slice(0, 2),
  province: provinces.get(code.slice(0, 2)),
}));

const districts = [...namesOf('districts.csv')].map(([code, name]) => ({ code, name }));
export const districtsOf = (code) => districts.filter((district) => district.code.startsWith(`${code}.`));

/** All schools of a regency. Read again each time: together they need too much memory. */
export const schoolsOf = (code) => read(`schools/${code}.csv`);

const osm = Map.groupBy(read('osm-positions.csv'), ({ village_code: village }) => village.slice(0, 5));
export const osmOf = (code) => osm.get(code) ?? [];
export const OSM_COUNT = [...osm.values()].flat().length;

const madrasah = new Map(read('madrasah.csv').map((row) => [row.regency_code, row]));
export const madrasahOf = (code) => madrasah.get(code);
export const MADRASAH_DATE = [...madrasah.values()][0].date;

export const summary = Map.groupBy(read('summary.csv'), (row) => row.regency_code);
export const countOf = (code) => summary.get(code).reduce((total, { schools }) => total + Number(schools), 0);

// In the addresses of the data that a page loads, so that a browser never mixes the files of two versions.
const hash = createHash('sha256');

[...regions.map(({ code }) => `schools/${code}.csv`), 'osm-positions.csv'].forEach((file) =>
  hash.update(readFileSync(path.join(DATA_DIR, file))),
);
export const REVISION = hash.digest('hex').slice(0, 10);

// The semester of the numbers, the day of the download, and how many listed schools are not open.
export const ABOUT = JSON.parse(readFileSync(path.join(DATA_DIR, 'about.json'), 'utf8'));
export const HIDDEN_COUNT = read('hidden.csv').length;

export const TOTAL = regions.reduce((total, { code }) => total + countOf(code), 0);

let stats;

/** The numbers of each compared type, by region code, and for the whole country under "all". */
export function allStats() {
  if (!stats) {
    const country = [];

    stats = new Map(
      regions.map(({ code }) => {
        const compared = schoolsOf(code).filter(({ type }) => COMPARED.includes(type));

        country.push(
          ...compared.map(({ type, status, students, classes, teachers, accreditation }) => ({
            type,
            status,
            students,
            classes,
            teachers,
            accreditation,
          })),
        );

        return [code, byType(compared)];
      }),
    );
    stats.set('all', byType(country));
  }

  return stats;
}

const byType = (schools) =>
  Object.fromEntries(COMPARED.map((type) => [type, statsOf(schools.filter((school) => school.type === type))]));
