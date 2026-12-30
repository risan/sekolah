// Downloads the schools of OpenStreetMap into raw/osm.json. They only give positions: too many schools are missing there.
import { mkdirSync } from 'node:fs';
import { writeWhole } from './files.js';
import { mapInTurn } from './pool.js';
import { withoutContacts } from './schools.js';

const API = 'https://overpass-api.de/api/interpreter';
// South, west, north, east. Together they cover Indonesia; one question for the whole country is too big.
const BOXES = [
  [-11.1, 94.5, -1, 103],
  [-1, 94.5, 6.5, 101],
  [-1, 101, 6.5, 109.5],
  [-5.7, 103, -1, 109.5],
  [-8.6, 103, -5.7, 106.9],
  [-8.6, 106.9, -5.7, 108.6],
  [-8.9, 108.6, -5.5, 110.6],
  [-8.9, 110.6, -5.5, 112.4],
  [-8.9, 112.4, -5.5, 114.6],
  [-11.2, 114.6, -5.5, 120],
  [-11.2, 120, -5.5, 127.5],
  [-5.5, 109.5, 4.6, 118.7],
  [-5.5, 118.7, 6, 127.5],
  [-11.2, 127.5, 3, 141.1],
];

/** What we keep of an answer: the other tags can hold phone numbers. */
export function parseOsm({ remark, osm3s, elements }) {
  // The server answers 200 with a remark and half of the schools when it runs out of time.
  if (remark || !elements?.length) {
    throw new Error(`OpenStreetMap gave no full answer: ${remark ?? 'no schools'}`);
  }

  return {
    date: osm3s.timestamp_osm_base,
    schools: elements.map(({ type, id, tags, center, lat, lon }) => ({
      id: `${type}/${id}`,
      name: withoutContacts(tags.name),
      lat: center?.lat ?? lat,
      lng: center?.lon ?? lon,
    })),
  };
}

// The one that comes first in the name counts: "SD Tanah Mas" is no MA.
const TYPES = [
  ['sd', /\bsd([ns])?\b|\bsdit\b/],
  ['smp', /\bsmp([ns])?\b|\bsltp([ns])?\b/],
  ['sma', /\bsma([ns])?\b|\bsmu([ns])?\b/],
  ['smk', /\bsmk([ns])?\b|\bstm\b/],
  ['mi', /\bmi([ns])?\b|\bibtidaiyah\b/],
  ['mts', /\bmts([ns])?\b|\btsanawiyah\b/],
  ['ma', /\bma([ns])?\b|\baliyah\b/],
  ['tk', /\btk([ns])?\b/],
  ['ra', /\bra\b/],
  ['kb', /\bkb\b/],
  ['paud', /\bpaud\b/],
  ['slb', /\bslb([ns])?\b/],
  ['pkbm', /\bpkbm\b/],
  ['lkp', /\blkp\b/],
];
const LONG_TYPES = [
  [/\bsekolah dasar\b/, 'sd'],
  [/\bsekolah menengah pertama\b/, 'smp'],
  [/\bsekolah menengah atas\b/, 'sma'],
  [/\bsekolah menengah kejuruan\b/, 'smk'],
  [/\bsekolah luar biasa\b/, 'slb'],
  [/\btaman kanak kanak\b/, 'tk'],
  [/\bkelompok bermain\b/, 'kb'],
];
const PRESCHOOLS = ['tk', 'ra', 'kb', 'paud'];
const COMMON_WORDS =
  /\b(upt|uptd|spf|satuan|pendidikan|formal|negeri|negri|swasta|n|s|sekolah|dasar|menengah|pertama|atas|kejuruan|madrasah|taman|kanak|kelompok|bermain|kec|kecamatan|kab|kabupaten|kota|desa|no|nomor|inpres)\b/g;

/**
 * The type, the status when the name has it, and the words that tell schools apart: these are the same for
 * "SDN 01 Melong" and "SD Negeri Melong 1". Null for a name without a type or without any other word.
 */
export function readName(name) {
  const words = name
    .toLowerCase()
    .replace(/[`'’.]/g, '')
    .replace(/[^a-z0-9]+/g, ' ');
  const text = LONG_TYPES.reduce((result, [long, short]) => result.replace(long, short), words)
    .replace(/\b(smp|sma|smk|sd|tk) ?it\b/, '$1 it')
    .replace(/\b(sd|smp|sma|smk|mts|mi|ma)([ns]?)(\d+)/, '$1$2 $3');
  const [found] = TYPES.map(([type, pattern]) => ({ type, match: text.match(pattern) }))
    .filter(({ match }) => match)
    .sort((a, b) => a.match.index - b.match.index);

  if (!found) {
    return null;
  }

  const rest = text
    .replace(found.match[0], ' ')
    .replace(COMMON_WORDS, ' ')
    .replace(/\b0+(\d)/g, '$1')
    .split(/\s+/)
    .filter(Boolean)
    .sort()
    .join(' ');
  const letter = found.match.slice(1).find(Boolean);
  const isPublic = letter === 'n' || /\b(negeri|negri|n)\b/.test(text);
  const isPrivate = letter === 's' || /\bswasta\b/.test(text);
  const status = (isPublic && 'public') || (isPrivate && 'private') || '';

  return rest ? { type: found.type, status, rest } : null;
}

/** The names that can be of one school. "PAUD" is a word for every preschool, so all of those are rivals. */
const rivalKey = ({ type, rest }) => `${PRESCHOOLS.includes(type) ? 'preschool' : type} ${rest}`;

/**
 * The pairs of a school and its point in OpenStreetMap: the only school with that name in the district, on both sides,
 * and in the village that the register gives. `locate` gives a point with its village code.
 */
export function matchSchools(rows, osmSchools, locate) {
  const ours = Object.groupBy(
    rows.map((row) => ({ row, read: readName(row.name) })).filter(({ row, read }) => read && row.district_code),
    ({ row, read }) => `${row.district_code} ${rivalKey(read)}`,
  );
  const keys = new Set(Object.keys(ours).map((key) => key.slice(9)));
  const theirs = Object.groupBy(
    osmSchools
      .filter(({ read }) => read && keys.has(rivalKey(read)))
      .map((school) => ({ ...school, ...locate(school) }))
      .filter(({ code }) => code),
    ({ code, read }) => `${code.slice(0, 8)} ${rivalKey(read)}`,
  );

  return Object.entries(theirs).flatMap(([key, points]) =>
    (ours[key] ?? []).flatMap(({ row, read }) => {
      const isSame = (other) => other.read.type === read.type;
      const isGeneral = read.type === 'paud';
      const [school, ...otherSchools] = ours[key].filter(
        (other) => isGeneral || isSame(other) || other.read.type === 'paud',
      );
      const [point, ...otherPoints] = points.filter(
        (other) => isGeneral || isSame(other) || other.read.type === 'paud',
      );
      const isRight =
        school?.row === row &&
        !otherSchools.length &&
        point &&
        !otherPoints.length &&
        isSame(point) &&
        point.code === row.village_code &&
        (!point.read.status || point.read.status === row.status);

      return isRight ? [{ row, point }] : [];
    }),
  );
}

const kilometers = (a, b) => Math.hypot(a.lat - b.lat, (a.lng - b.lng) * Math.cos((a.lat * Math.PI) / 180)) * 111.2;

/** The points for the schools that have none of their own in their village. */
export function toOsmRows(matches) {
  return matches
    .filter(({ row }) => row.position !== 'village')
    .map(({ row, point }) => ({
      npsn: row.npsn,
      village_code: row.village_code,
      lat: point.lat,
      lng: point.lng,
      osm_id: point.id,
    }));
}

/** Throws unless the matches agree with the ministry, for the schools whose own point is in their village too. */
export function checkMatches(matches) {
  const known = matches.filter(({ row }) => row.position === 'village');
  const share = known.filter(({ row, point }) => kilometers(row, point) < 0.5).length / known.length;

  if (!(share >= 0.95)) {
    throw new Error(`Only ${(share * 100).toFixed(1)}% of the points in OpenStreetMap are close to the known ones`);
  }

  return { compared: known.length, within500m: `${(share * 100).toFixed(1)}%` };
}

async function askBox(box, triesLeft = 4) {
  const query = `[out:json][timeout:170];nwr["amenity"~"^(school|kindergarten)$"]["name"](${box});out center tags;`;

  try {
    const response = await fetch(API, {
      method: 'POST',
      headers: { 'User-Agent': 'sekolah-data/1.0' },
      body: new URLSearchParams({ data: query }),
      signal: AbortSignal.timeout(200_000),
    });

    if (!response.ok) {
      throw new Error(`${API}: ${response.status}`);
    }

    return parseOsm(await response.json());
  } catch (error) {
    if (triesLeft <= 1) {
      throw error;
    }

    await new Promise((resolve) => setTimeout(resolve, 15_000));

    return askBox(box, triesLeft - 1);
  }
}

if (import.meta.main) {
  const answers = await mapInTurn(BOXES, 2, (box) => askBox(box));
  // A school on the edge of two boxes is in both.
  const schools = new Map(answers.flatMap((answer) => answer.schools).map((school) => [school.id, school]));
  const [date] = answers.map((answer) => answer.date).sort();

  mkdirSync('raw', { recursive: true });
  writeWhole('raw/osm.json', JSON.stringify({ date, schools: [...schools.values()] }));
  console.log(schools.size, 'schools in OpenStreetMap,', date);
}
