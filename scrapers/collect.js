// Collects the schools of the regencies in data/regencies.csv, or only of the codes given as arguments.
import { readFileSync, writeFileSync } from 'node:fs';
import { feature } from 'topojson-client';
import { nameKey, parseRegister, toCsv, toRow } from './schools.js';

const SEKOLAH_KITA = 'https://sekolah.data.kemendikdasmen.go.id/v1/sekolah-service/sekolah';
const REGISTER = 'https://referensi.data.kemendikdasmen.go.id/satpen';
const LEVELS = ['paud', 'dikdas', 'dikmen', 'dikmas'];
const PAGE_SIZE = 100; // the most that the service allows
const REQUESTS_AT_ONCE = 4;

async function request(url, body) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await fetch(url, {
        method: body ? 'POST' : 'GET',
        headers: { 'User-Agent': 'sekolah-data/1.0', 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(20_000),
      });

      if (!response.ok) {
        throw new Error(`${response.status} from ${url}`);
      }

      return await response.text();
    } catch (error) {
      if (attempt === 3) {
        throw error;
      }

      await new Promise((resolve) => setTimeout(resolve, attempt * 2000));
    }
  }
}

async function mapInTurn(items, task) {
  const results = [];
  const queue = items.entries();

  await Promise.all(
    Array.from({ length: REQUESTS_AT_ONCE }, async () => {
      for (const [index, item] of queue) {
        results[index] = await task(item);
      }
    }),
  );

  return results;
}

async function listSchools(regency) {
  const schools = new Map();
  let total = 0;

  for (let page = 0; page * PAGE_SIZE <= total; page += 1) {
    const answer = JSON.parse(
      await request(`${SEKOLAH_KITA}/cari-sekolah`, {
        page,
        size: PAGE_SIZE,
        keyword: '',
        kabupaten_kota: regency.name,
        bentuk_pendidikan: '',
        status_sekolah: '',
      }),
    );

    total = answer.total;
    answer.data
      .filter((school) => school.kabupaten === regency.name)
      .forEach((school) => schools.set(school.npsn, school));
  }

  if (schools.size !== total) {
    throw new Error(`${regency.name}: the list says ${total} schools, but has ${schools.size}`);
  }

  return [...schools.values()];
}

/** The register leaves out schools that closed or merged, and it knows the village of each school. */
async function readRegister(regency) {
  const districts = new Set();

  for (const level of LEVELS) {
    const html = await request(`${REGISTER}/${level}/${regency.register_code}/2`);
    const codes = html.matchAll(new RegExp(`/satpen/${level}/(\\d{6})/3`, 'g'));
    [...codes].forEach(([, code]) => districts.add(code));
  }

  const pages = [...districts].flatMap((code) => LEVELS.map((level) => `${level}/${code}/3`));
  const schools = await mapInTurn(pages, async (page) => parseRegister(await request(`${REGISTER}/${page}`)));

  return new Map(schools.flat().map((school) => [school.npsn, school]));
}

function readCsv(file) {
  const [header, ...lines] = readFileSync(file, 'utf8').trim().split('\n');
  const names = header.split(',');

  return lines.map((line) => Object.fromEntries(line.split(',').map((value, index) => [names[index], value])));
}

async function collect(regency) {
  const topology = JSON.parse(readFileSync(`data/borders/${regency.code}.json`, 'utf8'));
  const villages = feature(topology, topology.objects[regency.code]).features;
  const villageCodes = new Map(
    readCsv('data/villages.csv')
      .filter(({ code }) => code.startsWith(`${regency.code}.`))
      .map(({ code, name }) => [nameKey(name), code]),
  );

  const [listed, register] = await Promise.all([listSchools(regency), readRegister(regency)]);
  const listedNumbers = new Set(listed.map(({ npsn }) => npsn));
  const missing = [...register.keys()].filter((npsn) => !listedNumbers.has(npsn));

  if (missing.length) {
    throw new Error(`${regency.name}: only the register has ${missing.join(', ')}`);
  }

  const open = listed.filter(({ npsn }) => register.has(npsn));
  const rows = await mapInTurn(open, async (school) => {
    const registered = register.get(school.npsn);
    const village = villageCodes.get(nameKey(registered.village));

    if (!village) {
      throw new Error(`${school.npsn}: no village is called ${registered.village}`);
    }

    const { data } = JSON.parse(await request(`${SEKOLAH_KITA}/full-detail/${school.sekolah_id}`));

    return toRow({ listed: school, detail: data, registered, village, villages });
  });

  rows.sort((a, b) => a.village_code.localeCompare(b.village_code) || a.npsn.localeCompare(b.npsn));
  writeFileSync(`data/schools/${regency.code}.csv`, toCsv(rows));

  const count = (column) => rows.filter((row) => row[column] !== '').length;
  console.log(
    `${regency.name}: ${rows.length} schools, ${listed.length - rows.length} closed ones left out. ` +
      `With students: ${count('students')}, teachers: ${count('teachers')}, position: ${count('lat')}`,
  );
}

const wanted = process.argv.slice(2);

for (const regency of readCsv('data/regencies.csv')) {
  if (!wanted.length || wanted.includes(regency.code)) {
    await collect(regency);
  }
}
