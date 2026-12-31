// Makes data/schools/ and data/summary.csv from raw/. The regions come from Wilayah ID, next to this repository.
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { bbox, feature } from 'topojson-client';
import { writeWhole } from './files.js';
import { checkMatches, matchSchools, readName, toOsmRows } from './osm.js';
import {
  SEMESTER,
  findPlace,
  guessPlace,
  hideDoubtful,
  isInside,
  mostCommon,
  readCsv,
  toCsv,
  toRow,
} from './schools.js';

const WILAYAH = '../wilayah-id/data';

const readRegions = (name) => readCsv(readFileSync(`${WILAYAH}/${name}.csv`, 'utf8'));

// Not on import: the tests run without Wilayah ID.
const readPlaces = () => ({
  districtsOf: Object.groupBy(readRegions('districts'), (district) => district.regency_code),
  // The names in the register that differ too much from the official ones. The villages of the schools prove each pair.
  otherNames: new Map(
    readCsv(readFileSync('data/district-names.csv', 'utf8')).map((row) => [
      `${row.regency_code} ${row.name}`,
      row.district_code,
    ]),
  ),
  villagesOf: Object.groupBy(readRegions('villages'), (village) => village.district_code),
});

function findDistrict({ districtsOf, otherNames }, regencyCode, name) {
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

/** The open schools of a download. An old download does not say which schools are closed: some of those are open. */
export function onlyOpen(schools, code) {
  if (schools.some(({ registered, closed }) => !registered && !closed)) {
    throw new Error(`raw/${code}.ndjson.gz is from an old version. Delete it and download it again`);
  }

  return schools.filter(({ registered }) => registered);
}

const readDownload = (code) =>
  gunzipSync(readFileSync(`raw/${code}.ndjson.gz`))
    .toString()
    .trimEnd()
    .split('\n')
    .map((line) => JSON.parse(line));
const readSchools = (code) => onlyOpen(readDownload(code), code);

const isElsewhere = ({ registered }, regency) => registered.regency && registered.regency !== regency.name;

/** The list has a few schools in another regency than the register. The register decides. */
export function moveSchools(schools, regency, moved) {
  const here = new Map(
    schools.filter((school) => !isElsewhere(school, regency)).map((school) => [school.npsn, school]),
  );

  for (const school of moved.filter(({ registered }) => registered.regency === regency.name)) {
    const known = here.get(school.npsn);

    if (known?.listed || (known && known.registered.name !== school.registered.name)) {
      throw new Error(`${school.npsn} is two schools: ${known.registered.name} and ${school.registered.name}`);
    }

    here.set(school.npsn, { ...school, registered: known?.registered ?? school.registered });
  }

  return [...here.values()];
}

function buildRegency({ code }, schools, osmSchools, places) {
  const topology = JSON.parse(readFileSync(`${WILAYAH}/borders/${code}.json`, 'utf8'));
  const borders = feature(topology, topology.objects[code]).features;

  const rows = Object.values(Object.groupBy(schools, ({ registered }) => registered.district))
    .flatMap((inDistrict) => {
      const district = findDistrict(places, code, inDistrict[0].registered.district);

      return buildDistrict(
        inDistrict,
        district,
        places.villagesOf[district?.code] ?? [],
        borders.filter(({ properties }) => properties.c.startsWith(`${district?.code}.`)),
      );
    })
    .sort((a, b) => a.village_code.localeCompare(b.village_code) || a.npsn.localeCompare(b.npsn));
  const [west, south, east, north] = bbox(topology);
  const nearby = osmSchools.filter(({ lat, lng }) => lng >= west && lng <= east && lat >= south && lat <= north);

  return { rows, matches: matchSchools(rows, nearby, (point) => locate(point, borders)) };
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
      classes: sum(schools, 'classes'),
      with_teachers: schools.filter(({ teachers }) => teachers).length,
      teachers: sum(schools, 'teachers'),
      with_accreditation: schools.filter(({ accreditation }) => accreditation).length,
      accreditation_a: schools.filter(({ accreditation }) => accreditation === 'A').length,
      with_position: schools.filter(({ position }) => position).length,
    }));
}

/** The borders for the map of the site. */
function mapBorders(regencies) {
  const topology = JSON.parse(readFileSync(`${WILAYAH}/borders/regencies.json`, 'utf8'));
  const shapes = topology.objects.regencies.geometries;

  shapes.forEach((shape) => {
    shape.properties = { code: shape.properties.c };
  });

  if (
    String(shapes.map(({ properties }) => properties.code).sort()) !== String(regencies.map(({ code }) => code).sort())
  ) {
    throw new Error('The borders are not those of the regencies');
  }

  return JSON.stringify(topology);
}

/**
 * The semester of the numbers, from those of the schools with students. Throws while the ministry moves to a new one,
 * because then many schools have not reported yet, and when it is not `published` or one of the two after that.
 */
export function findSemester(semesters, published) {
  const semester = mostCommon(semesters) ?? '';
  const share = semesters.filter((other) => other === semester).length / semesters.length;
  const age = (code) => Number(code.slice(0, 4)) * 2 + Number(code.slice(4));
  const steps = age(semester) - age(published);

  if (!SEMESTER.test(semester) || !(steps >= 0 && steps <= 2)) {
    throw new Error(`The numbers are of semester "${semester}", and the published ones of ${published}`);
  }

  if (share < 0.98) {
    throw new Error(
      `Only ${(share * 100).toFixed(1)}% of the schools have numbers of semester ${semester}. Wait a month`,
    );
  }

  return semester;
}

// Less than this is no news for one type in one regency: the ministry changes such numbers from day to day.
const SMALL = { students: 300, classes: 30, teachers: 30 };
// The column with the number of schools behind each sum.
const REPORTERS = { students: 'with_students', classes: 'with_students', teachers: 'with_teachers' };

/**
 * Throws when a total differs more from the published one than schools change in a few months: for the country, for each
 * type, and for each type in each regency. A small group can change by a few schools.
 */
export function checkChange(before, after) {
  const problems = [];
  const columns = Object.keys(after[0]).filter((column) => !['regency_code', 'type'].includes(column));
  const groupsOf = (rows, keyOf) => {
    const groups = new Map();

    for (const row of rows) {
      const group = groups.get(keyOf(row)) ?? Object.fromEntries(columns.map((column) => [column, 0]));

      columns.forEach((column) => {
        group[column] += Number(row[column]);
      });
      groups.set(keyOf(row), group);
    }

    return groups;
  };
  const compare = (keyOf, share, fewSchools, small = {}) => {
    const [old, now] = [before, after].map((rows) => groupsOf(rows, keyOf));

    for (const key of new Set([...old.keys(), ...now.keys()])) {
      for (const column of columns) {
        const [was, is] = [old, now].map((groups) => groups.get(key)?.[column] ?? 0);
        // A sum of people or classes counts in average schools of its group.
        const reporters = old.get(key)?.[REPORTERS[column]];
        const one = (reporters && was / reporters) || 1;
        const isGone = is === 0 && was >= 3 * one;

        if (isGone || Math.abs(is - was) > Math.max(was * share, fewSchools * one, small[column] ?? 0)) {
          problems.push(`${key}: ${was} ${column} became ${is}`);
        }
      }
    }
  };

  compare(() => 'Indonesia', 0.02, 0);
  compare(({ type }) => type, 0.1, 10);
  compare(({ regency_code: code, type }) => `${code} ${type}`, 0.2, 5, SMALL);

  if (problems.length) {
    const more = problems.length > 40 ? `\nand ${problems.length - 40} more` : '';

    throw new Error(
      `The data changed too much:\n${problems.slice(0, 40).join('\n')}${more}\nWhen this is right, delete data/summary.csv first`,
    );
  }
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
  const places = readPlaces();
  const regencies = readCsv(readFileSync('data/regencies.csv', 'utf8'));
  const missing = regencies.filter(({ code }) => !existsSync(`raw/${code}.ndjson.gz`));

  if (missing.length) {
    throw new Error(`Not downloaded yet: ${missing.map(({ code }) => code).join(' ')}`);
  }

  if (!existsSync('raw/osm.json')) {
    throw new Error('Not downloaded yet: raw/osm.json');
  }

  const osm = JSON.parse(readFileSync('raw/osm.json', 'utf8'));
  const osmSchools = osm.schools.map((school) => ({ ...school, read: readName(school.name) }));
  const matches = [];
  const files = new Map();
  const summary = [];
  const hidden = [];
  const seen = new Set();
  // The semester of each school with students, and the numbers of the schools that are not open.
  const semesters = [];
  const closed = new Set();
  // The day of the download of each regency.
  const collected = [];
  const counts = { schools: 0, noDistrict: 0, noVillage: 0, inVillage: 0, inDistrict: 0, moved: 0 };

  const moved = regencies.flatMap((regency) => {
    const schools = readDownload(regency.code);

    schools.filter((school) => school.closed).forEach(({ npsn }) => closed.add(npsn));
    collected.push(schools[0].collected);
    semesters.push(...schools.filter(({ detail }) => detail?.students).map(({ detail }) => detail.semester));

    return onlyOpen(schools, regency.code).filter((school) => isElsewhere(school, regency));
  });
  const semester = findSemester(semesters, JSON.parse(readFileSync('data/about.json', 'utf8')).semester);
  const unknown = moved.find(({ registered }) => !regencies.some(({ name }) => name === registered.regency));

  if (unknown) {
    throw new Error(`${unknown.npsn} is in an unknown regency: ${unknown.registered.regency}`);
  }

  for (const regency of regencies) {
    const { rows, matches: found } = buildRegency(
      regency,
      moveSchools(readSchools(regency.code), regency, moved),
      osmSchools,
      places,
    );
    matches.push(...found);
    checkOnce(
      rows.map(({ npsn }) => npsn),
      seen,
    );
    hidden.push(
      ...rows.flatMap((row) => hideDoubtful(row, semester)).map((entry) => ({ regency_code: regency.code, ...entry })),
    );
    summary.push(...summarize(regency, rows));
    files.set(`data/schools/${regency.code}.csv`, toCsv(rows));

    counts.schools += rows.length;
    counts.noDistrict += rows.filter((row) => !row.district_code).length;
    counts.noVillage += rows.filter((row) => !row.village_code).length;
    counts.inVillage += rows.filter((row) => row.position === 'village').length;
    counts.inDistrict += rows.filter((row) => row.position === 'district').length;
  }

  const osmCheck = checkMatches(matches);
  const osmPositions = toOsmRows(matches);

  counts.moved = moved.length;

  if (existsSync('data/summary.csv')) {
    checkChange(readCsv(readFileSync('data/summary.csv', 'utf8')), summary);
  }

  const located = (counts.inVillage + counts.inDistrict) / counts.schools;

  if (located < 0.7 || located > 0.8) {
    throw new Error(
      `${(located * 100).toFixed(1)}% of the schools have a point, but the site says about three of four`,
    );
  }

  if (!collected.every((day) => /^20\d\d-\d\d-\d\d$/.test(day))) {
    throw new Error('A download in raw/ does not say its day. Delete it and download it again');
  }

  // What the texts of the site say about the data.
  const about = { semester, date: collected.sort().at(-1), osm_date: osm.date.slice(0, 10), closed: closed.size };
  files.set('data/about.json', `${JSON.stringify(about, null, 2)}\n`);
  files.set('data/summary.csv', toCsv(summary));
  // The site has no Wilayah ID next to it.
  files.set('data/provinces.csv', toCsv(readRegions('provinces'), ['code', 'name']));
  files.set('data/districts.csv', toCsv(readRegions('districts'), ['code', 'name']));
  files.set('data/borders/regencies.json', mapBorders(regencies));
  files.set('data/osm-positions.csv', toCsv(osmPositions, ['npsn', 'village_code', 'lat', 'lng', 'osm_id']));
  files.set('data/hidden.csv', toCsv(hidden, ['regency_code', 'npsn', 'name', 'type', 'column', 'value', 'reason']));

  // Only now that everything is right, the old files make place.
  mkdirSync('data/schools', { recursive: true });
  files.forEach((text, path) => writeWhole(path, text));
  console.log(regencies.length, 'regencies', { ...counts, hidden: hidden.length });
  console.log(osmPositions.length, 'positions from OpenStreetMap of', osm.date, osmCheck);
}

if (import.meta.main) {
  build();
}
