// Makes data/schools/ and data/summary.csv from raw/. The regions come from Wilayah ID, next to this repository.
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { feature } from 'topojson-client';
import { writeWhole } from './files.js';
import { findPlace, guessPlace, hideDoubtful, isInside, mostCommon, readCsv, toCsv, toRow } from './schools.js';

const WILAYAH = '../wilayah-id/data';

const readRegions = (name) => readCsv(readFileSync(`${WILAYAH}/${name}.csv`, 'utf8'));
const districtsOf = Object.groupBy(readRegions('districts'), (district) => district.regency_code);
// The names in the register that differ too much from the official ones. The villages of the schools prove each pair.
const otherNames = new Map(
  readCsv(readFileSync('data/district-names.csv', 'utf8')).map((row) => [
    `${row.regency_code} ${row.name}`,
    row.district_code,
  ]),
);
const villagesOf = Object.groupBy(readRegions('villages'), (village) => village.district_code);

function findDistrict(regencyCode, name) {
  const code = otherNames.get(`${regencyCode} ${name}`);

  return code
    ? districtsOf[regencyCode].find((district) => district.code === code)
    : findPlace(districtsOf[regencyCode], name);
}

/** The point as we publish it, with the code of the village around it when that is in the given borders. */
function locate(detail, borders) {
  if (!detail?.lat || !detail.lng) {
    return null;
  }

  const [lat, lng] = [detail.lat.toFixed(5), detail.lng.toFixed(5)];
  const code = borders.find((border) => isInside(border, Number(lng), Number(lat)))?.properties.c;

  return code ? { lat, lng, code } : null;
}

/** Whether the school is where it says: in its village, or else in its district. */
export function checkPosition(point, village, villagesAtPoint) {
  // Schools of many villages with one point: somebody made it up. With two, only the one in its village can be right.
  if (!point || villagesAtPoint > 2) {
    return '';
  }

  if (point.code === village?.code) {
    return 'village';
  }

  return villagesAtPoint === 1 ? 'district' : '';
}

/** The official village, or a guess when most points of its schools are really in there. */
export function findVillage(villages, name, points) {
  const found = findPlace(villages, name);

  if (found) {
    return found;
  }

  const guess = guessPlace(villages, name);

  return guess && mostCommon(points.map(({ code }) => code)) === guess.code ? guess : undefined;
}

export function buildDistrict(schools, district, villages, borders) {
  const located = schools.map((school) => ({ school, point: locate(school.detail, borders) }));
  const villagesAt = Object.groupBy(
    located.filter(({ point }) => point),
    ({ point }) => `${point.lat} ${point.lng}`,
  );
  const inVillages = Object.values(Object.groupBy(located, ({ school }) => school.registered.village));

  return inVillages.flatMap((inVillage) => {
    const points = inVillage.map(({ point }) => point).filter(Boolean);
    const village = findVillage(villages, inVillage[0].school.registered.village, points);

    return inVillage.map(({ school, point }) => {
      const neighbors = point ? villagesAt[`${point.lat} ${point.lng}`] : [];
      const villagesAtPoint = new Set(neighbors.map((neighbor) => neighbor.school.registered.village)).size;

      return toRow(school, { district, village, point, position: checkPosition(point, village, villagesAtPoint) });
    });
  });
}

function buildRegency(code) {
  const topology = JSON.parse(readFileSync(`${WILAYAH}/borders/${code}.json`, 'utf8'));
  const borders = feature(topology, topology.objects[code]).features;
  const schools = gunzipSync(readFileSync(`raw/${code}.ndjson.gz`))
    .toString()
    .trimEnd()
    .split('\n')
    .map((line) => JSON.parse(line))
    .filter(({ registered }) => registered);

  return Object.values(Object.groupBy(schools, ({ registered }) => registered.district))
    .flatMap((inDistrict) => {
      const district = findDistrict(code, inDistrict[0].registered.district);

      return buildDistrict(
        inDistrict,
        district,
        villagesOf[district?.code] ?? [],
        borders.filter(({ properties }) => properties.c.startsWith(`${district?.code}.`)),
      );
    })
    .sort((a, b) => a.village_code.localeCompare(b.village_code) || a.npsn.localeCompare(b.npsn));
}

/** The totals of each type. A total is empty when no school has a number. */
export function summarize(regency, rows) {
  const sum = (schools, column) => schools.reduce((total, school) => total + Number(school[column]), 0) || '';

  return Object.entries(Object.groupBy(rows, ({ type }) => type))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([type, schools]) => ({
      regency_code: regency.code,
      type,
      schools: schools.length,
      public: schools.filter(({ status }) => status === 'public').length,
      with_students: schools.filter(({ students }) => students).length,
      students: sum(schools, 'students'),
      with_teachers: schools.filter(({ teachers }) => teachers).length,
      teachers: sum(schools, 'teachers'),
    }));
}

/** Throws when a school is in two regencies, for example because it moved during the download. */
export function checkOnce(numbers, seen) {
  for (const npsn of numbers) {
    if (seen.has(npsn)) {
      throw new Error(`${npsn} is there twice. Download its regencies again`);
    }

    seen.add(npsn);
  }
}

function build() {
  const regencies = readCsv(readFileSync('data/regencies.csv', 'utf8'));
  const missing = regencies.filter(({ code }) => !existsSync(`raw/${code}.ndjson.gz`));

  if (missing.length) {
    throw new Error(`Not downloaded yet: ${missing.map(({ code }) => code).join(' ')}`);
  }

  const files = new Map();
  const summary = [];
  const hidden = [];
  const seen = new Set();
  const counts = { schools: 0, noDistrict: 0, noVillage: 0, inVillage: 0, inDistrict: 0 };

  for (const regency of regencies) {
    const rows = buildRegency(regency.code);
    checkOnce(
      rows.map(({ npsn }) => npsn),
      seen,
    );
    hidden.push(...rows.flatMap(hideDoubtful).map((entry) => ({ regency_code: regency.code, ...entry })));
    summary.push(...summarize(regency, rows));
    files.set(`data/schools/${regency.code}.csv`, toCsv(rows));

    counts.schools += rows.length;
    counts.noDistrict += rows.filter((row) => !row.district_code).length;
    counts.noVillage += rows.filter((row) => !row.village_code).length;
    counts.inVillage += rows.filter((row) => row.position === 'village').length;
    counts.inDistrict += rows.filter((row) => row.position === 'district').length;
  }

  files.set('data/summary.csv', toCsv(summary));
  files.set('data/hidden.csv', toCsv(hidden, ['regency_code', 'npsn', 'name', 'type', 'column', 'value', 'reason']));

  // Only now that everything is right, the old files make place.
  mkdirSync('data/schools', { recursive: true });
  files.forEach((text, path) => writeWhole(path, text));
  console.log(regencies.length, 'regencies', { ...counts, hidden: hidden.length });
}

if (import.meta.main) {
  build();
}
