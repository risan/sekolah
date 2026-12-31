// Downloads the schools of every regency in data/regencies.csv into raw/, or only of the codes given as arguments.
// A regency that is already in raw/ is skipped, so a run that stopped can go on.
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { writeWhole } from './files.js';
import { mapInTurn } from './pool.js';
import {
  byNumber,
  chooseListed,
  parseDistricts,
  parseRegister,
  parseSchoolPage,
  pickDetail,
  pickListed,
  readCsv,
} from './schools.js';

const SEKOLAH_KITA = 'https://sekolah.data.kemendikdasmen.go.id/v1/sekolah-service/sekolah';
const REGISTER = 'https://referensi.data.kemendikdasmen.go.id/satpen';
const LEVELS = ['paud', 'dikdas', 'dikmen', 'dikmas'];
const PAGE_SIZE = 100; // the most that the service allows
const REQUESTS_AT_ONCE = 8;
const ATTEMPTS = 5;
const FAILURES_IN_A_ROW = 5;

async function request(url, body, read) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await fetch(url, {
        method: body ? 'POST' : 'GET',
        headers: { 'User-Agent': 'sekolah-data/1.0', 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(30_000),
      });

      if (!response.ok) {
        throw new Error(`status ${response.status}`);
      }

      return read(await response.text());
    } catch (error) {
      if (attempt === ATTEMPTS) {
        throw new Error(`${url}: ${error.message}`, { cause: error });
      }

      await new Promise((resolve) => setTimeout(resolve, 2 ** attempt * 1000));
    }
  }
}

async function listSchools(regency) {
  const readPage = (page) =>
    request(
      `${SEKOLAH_KITA}/cari-sekolah`,
      {
        page,
        size: PAGE_SIZE,
        keyword: '',
        kabupaten_kota: regency.name,
        bentuk_pendidikan: '',
        status_sekolah: '',
      },
      (text) => {
        const answer = JSON.parse(text);

        if (answer.status_code !== 200) {
          throw new Error(answer.message);
        }

        return answer;
      },
    );
  const first = await readPage(0);
  const others = Array.from({ length: Math.ceil(first.total / PAGE_SIZE) - 1 }, (_, index) => index + 1);
  const pages = [first, ...(await mapInTurn(others, REQUESTS_AT_ONCE, readPage))];
  const schools = pages.flatMap(({ data }) => data);
  const found = new Set(schools.map((school) => school.sekolah_id)).size;

  if (!first.total || found !== first.total) {
    throw new Error(`the list says ${first.total} schools, but has ${found}`);
  }

  // The list also has a few colleges, without a school number.
  return schools
    .filter((school) => school.kabupaten === regency.name && school.bentuk_pendidikan !== 'Akademi Komunitas')
    .map(pickListed);
}

/** The schools on the district pages of the register, which know the village of each school. */
async function readRegister(regency) {
  const districts = new Map();

  for (const level of LEVELS) {
    const found = await request(`${REGISTER}/${level}/${regency.register_code}/2`, undefined, parseDistricts);
    found.forEach(({ code, name }) => districts.set(code, name));
  }

  const pages = [...districts].flatMap(([code, district]) => LEVELS.map((level) => ({ level, code, district })));
  const schools = await mapInTurn(pages, REQUESTS_AT_ONCE, async ({ level, code, district }) => {
    const found = await request(`${REGISTER}/${level}/${code}/3`, undefined, parseRegister);

    return found.map((school) => ({ ...school, district }));
  });

  return byNumber(schools.flat(), JSON.stringify);
}

/** Every school of the regency. `closed` is true when the register was asked about the school, and it is not open. */
export async function collect(regency) {
  const schoolsInList = await listSchools(regency);
  const register = await readRegister(regency);
  const unknown = [...new Set(schoolsInList.map(({ npsn }) => npsn))].filter((npsn) => !register.has(npsn));

  await mapInTurn(unknown, REQUESTS_AT_ONCE, async (npsn) => {
    const school = await request(`${REGISTER}/detail/${npsn}`, undefined, (html) => parseSchoolPage(html, npsn));

    if (school) {
      register.set(npsn, school);
    }
  });

  const listed = chooseListed(schoolsInList, register);
  const numbers = [...new Set([...register.keys(), ...listed.keys()])].sort();
  const lost = schoolsInList.find(({ npsn }) => !listed.has(npsn));

  if (lost) {
    throw new Error(`${lost.npsn} is in the list twice, and the register has another name`);
  }

  return mapInTurn(numbers, REQUESTS_AT_ONCE, async (npsn) => {
    const school = listed.get(npsn) ?? null;
    const registered = register.get(npsn) ?? null;
    const detail =
      registered && school
        ? await request(`${SEKOLAH_KITA}/full-detail/${school.sekolah_id}`, undefined, (text) =>
            pickDetail(JSON.parse(text).data, school),
          )
        : null;

    return { npsn, registered, closed: !registered, listed: school, detail };
  });
}

async function download(regency) {
  const schools = await collect(regency);
  // The site shows the day in Jakarta.
  const collected = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);

  writeWhole(
    `raw/${regency.code}.ndjson.gz`,
    gzipSync(schools.map((school) => `${JSON.stringify({ ...school, collected })}\n`).join('')),
  );

  return schools;
}

async function downloadAll() {
  const wanted = process.argv.slice(2);
  const regencies = readCsv(readFileSync('data/regencies.csv', 'utf8')).filter(
    ({ code }) => (!wanted.length || wanted.includes(code)) && !existsSync(`raw/${code}.ndjson.gz`),
  );
  const failed = [];
  let failuresInARow = 0;

  mkdirSync('raw', { recursive: true });

  for (const [index, regency] of regencies.entries()) {
    const start = Date.now();
    const say = (text) => console.log(`${index + 1}/${regencies.length} ${regency.code} ${regency.name}: ${text}`);

    try {
      const schools = await download(regency);
      say(`${schools.length} schools in ${Math.round((Date.now() - start) / 1000)} s`);
      failuresInARow = 0;
    } catch (error) {
      say(`FAILED: ${error.message}`);
      failed.push(regency.code);
      failuresInARow += 1;
    }

    if (failuresInARow === FAILURES_IN_A_ROW) {
      throw new Error(`${FAILURES_IN_A_ROW} regencies failed in a row, so a source is down or refuses us`);
    }
  }

  if (failed.length) {
    throw new Error(`Run again for ${failed.join(' ')}`);
  }
}

if (import.meta.main) {
  await downloadAll();
}
