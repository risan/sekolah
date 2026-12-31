const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function plainText(html) {
  return html
    .replace(/<[^>]+>/g, '')
    .replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (match, decimal, hex, name) => {
      if (name) {
        return ENTITIES[name.toLowerCase()] ?? match;
      }

      return String.fromCodePoint(decimal ? Number(decimal) : parseInt(hex, 16));
    })
    .replace(/\s+/g, ' ')
    .trim();
}

const STATUSES = ['NEGERI', 'SWASTA'];

/** The schools on the register page of one district. */
export function parseRegister(html) {
  const announced = plainText(html).match(/Menampilkan ([\d.]+) (?:satuan pendidikan|sekolah)/);

  if (!announced) {
    throw new Error('The register page does not say how many schools it has');
  }

  const schools = [...html.matchAll(/<tr[\s\S]*?<\/tr>/g)]
    .map(([row]) => [...row.matchAll(/<td[\s\S]*?<\/td>/g)].map(([cell]) => plainText(cell)))
    .filter((cells) => cells.length === 7)
    .map(([, npsn, name, type, status, , village]) => ({
      npsn,
      name: withoutContacts(name),
      type,
      status,
      village: withoutContacts(village),
    }));
  const unknown = schools.find(({ npsn, type, status }) => !npsn || !type || !STATUSES.includes(status));

  if (schools.length !== Number(announced[1].replaceAll('.', ''))) {
    throw new Error(`The register page says ${announced[1]} schools, but has ${schools.length}`);
  }

  if (unknown) {
    throw new Error(
      `The register page has a school with the status "${unknown.status}" and the type "${unknown.type}"`,
    );
  }

  return schools;
}

/**
 * The page of one school in the register. The district pages leave out some schools that this page calls active, so it
 * decides about every school that is only in the list. Returns null when the school closed or merged.
 */
export function parseSchoolPage(html, npsn) {
  const fields = new Map(
    [...html.matchAll(/<div class="detail-label">([^<]*)<\/div><div class="detail-value">([\s\S]*?)<\/div>/g)].map(
      ([, label, value]) => [label, plainText(value)],
    ),
  );
  const status = fields.get('Status Satuan Pendidikan ODS');
  const activity = fields.get('Indikator Keaktifan ODS');
  const isKnown = ['Aktif', 'Merger'].includes(status) && ['Aktif', 'Tidak Aktif'].includes(activity);

  if (fields.get('NPSN')?.split(' ')[0] !== npsn || !isKnown) {
    throw new Error(`The register page of ${npsn} does not say if the school is active`);
  }

  // Some merged schools are still marked as active, but they have no students.
  if (status !== 'Aktif' || activity !== 'Aktif') {
    return null;
  }

  const school = {
    npsn,
    name: fields.get('Nama'),
    type: fields.get('Bentuk Pendidikan'),
    status: fields.get('Status Sekolah'),
    village: fields.get('Desa/Kelurahan'),
    district: fields.get('Kecamatan'),
    regency: fields.get('Kabupaten/Kota'),
  };

  if (Object.values(school).some((value) => !value) || !STATUSES.includes(school.status)) {
    throw new Error(`The register page of ${npsn} is not complete`);
  }

  return { ...school, name: withoutContacts(school.name), village: withoutContacts(school.village) };
}

/** The districts on the register page of a regency. The page tells how many there must be. */
export function parseDistricts(html) {
  const announced = plainText(html).match(/Total wilayah ?(\d+)/);
  // Some links have spaces after the code.
  const districts = [...html.matchAll(/<a[^>]*href="\/satpen\/\w+\/(\w+)(?:%20)*\/3[^"]*"[^>]*>([\s\S]*?)<\/a>/g)].map(
    ([, code, name]) => ({ code, name: plainText(name) }),
  );

  if (districts.length !== Number(announced?.[1])) {
    throw new Error(`The register page says ${announced?.[1]} districts, but has ${districts.length}`);
  }

  return districts;
}

/** The schools by number. The same school twice is fine, but two different schools with one number are not. */
export function byNumber(schools, describe) {
  const found = new Map();

  for (const school of schools) {
    const other = found.get(school.npsn);

    if (other && describe(other) !== describe(school)) {
      throw new Error(`${school.npsn} is two schools: ${describe(other)} and ${describe(school)}`);
    }

    found.set(school.npsn, school);
  }

  return found;
}

/** The listed schools by number. The ministry lists a few schools twice; then the one with the name in the register counts. */
export function chooseListed(listed, register) {
  const isOther = ({ npsn, nama }) => register.has(npsn) && register.get(npsn).name !== withoutContacts(nama);
  const numbers = new Set(listed.map(({ npsn }) => npsn));
  const twice = new Set(listed.filter(({ npsn }) => !numbers.delete(npsn)).map(({ npsn }) => npsn));

  return byNumber(
    listed.filter((school) => !twice.has(school.npsn) || !isOther(school)),
    ({ npsn, nama, kecamatan }) => (register.has(npsn) ? `${nama} in ${kecamatan}` : npsn),
  );
}

/** What we keep from the list: nothing that can hold a phone number or email address, except a cleaned address. */
export function pickListed({ npsn, sekolah_id, nama, kecamatan, akreditasi, alamat_jalan }) {
  return {
    npsn,
    sekolah_id,
    nama: withoutContacts(nama),
    kecamatan,
    akreditasi,
    alamat_jalan: cleanAddress(alamat_jalan),
  };
}

export const SEMESTER = /^20\d\d[12]$/;

/** A number of people or classes, or null. */
function readCount(value) {
  if (value !== null && value !== undefined && !(Number.isInteger(value) && value >= 0)) {
    throw new Error(`"${value}" is not a number of people or classes`);
  }

  return value ?? null;
}

/** What we keep from the page of a school. */
export function pickDetail({ sekolah, rasio_siswa, ptk }, listed) {
  const school = sekolah?.[0];

  if (school?.npsn !== listed.npsn || school.sekolah_id !== listed.sekolah_id) {
    throw new Error(`Asked for ${listed.npsn}, but got ${school?.npsn}`);
  }

  const students = readCount(rasio_siswa?.[0]?.jml_pd);
  const semester = school.semester_id ?? '';

  if (students && !SEMESTER.test(semester)) {
    throw new Error(`${school.npsn} has students in the semester "${semester}"`);
  }

  return {
    npsn: school.npsn,
    semester,
    lat: school.lintang ?? null,
    lng: school.bujur ?? null,
    students,
    classes: readCount(rasio_siswa?.[0]?.jml_rombel),
    teachers: ptk?.[0] ? readCount(ptk[0].ptk_guru_l) + readCount(ptk[0].ptk_guru_p) : null,
  };
}

/** The lines of a CSV as objects. */
export function readCsv(text) {
  const parse = (line) =>
    [...`,${line}`.matchAll(/,(?:"((?:[^"]|"")*)"|([^,]*))/g)].map(
      ([, quoted, plain]) => quoted?.replaceAll('""', '"') ?? plain,
    );
  const [header, ...lines] = text.trimEnd().split(/\r?\n/).map(parse);

  return lines.map((cells) => Object.fromEntries(header.map((name, index) => [name, cells[index]])));
}

const PHONE_LABEL = /\b(?:te?le?po?n?|telephone|tlhp|tlpn?|phone|fax|faks?|faximile|hp|wa|whatsapp)\b/;
const MOBILE = /(?:\+?\b62|\b0)[\s.-]?8\d{1,2}[\s.-]?\d{3,4}[\s.-]?\d{3,5}\b/g;
const CONTACTS = [
  /\bhttps?:\/\/\S+/gi,
  /(?:\be-?mail\b[\s.:]*)?[\w.+-]*@\s*[\w.-]*/gi,
  /\be-?mail\b[\s.:]*/gi,
  // A label, or two such as "Telp/Fax", with a number of at least 5 digits. "HP No. 100" is a house.
  new RegExp(`(?:${PHONE_LABEL.source}[\\s./,:]*)+(?:no\\b[\\s.:]*)?[(+]?\\d(?:[\\s()./,-]*\\d){4,}\\)?`, 'gi'),
  new RegExp(`(?:${PHONE_LABEL.source}[\\s./,:]*)+\\(\\d*\\)?`, 'gi'),
  // An area code and a number, or a mobile number
  /\(0\d{2,3}\)[\s-]*\d(?:[\s-]?\d){4,}(?:\s*\/\s*\d{5,})?/g,
  /\b0[2-9]\d{1,2}[\s-]\d{5,}\b/g,
  MOBILE,
  /(?:\+62|\b0)[\d-]{8,}/g,
];

/** A name without a mobile number or email address. Unlike in an address, "LKP @NALIS" or "TK 0231" is a name. */
export function withoutContacts(name) {
  return plainText(name.replace(MOBILE, ' ').replace(/[\w.+-]+@[\w-]+(?:\.\w+)+/g, ' '));
}

/** An address, without the phone number or email address that some schools write in it. */
export function cleanAddress(address) {
  return CONTACTS.reduce((text, contact) => text.replace(contact, ' '), address ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

const PREFIX = /^(kecamatan|kec|kelurahan|kel|desa)\b\.?/;
const VILLAGE_WORD = /^(kampung|kampong|kp|nagari|lembang|gampong|meunasah|mns)\b\.?/;
const NUMBERS = [
  ['1', 'i', 'satu'],
  ['2', 'ii', 'dua'],
  ['3', 'iii', 'tiga'],
  ['4', 'iv', 'empat'],
  ['5', 'v', 'lima'],
  ['6', 'vi', 'enam'],
  ['7', 'vii', 'tujuh'],
  ['8', 'viii', 'delapan'],
  ['9', 'ix', 'sembilan'],
  ['10', 'x', 'sepuluh'],
];
const DIGITS = new Map(NUMBERS.flatMap(([digits, ...words]) => words.map((word) => [word, digits])));

export function nameKey(name) {
  return name
    .toLowerCase()
    .replace(PREFIX, '')
    .replace(/[^a-z0-9]/g, '');
}

/** The key without a word for "village", and with every number as digits. */
function looseKey(name) {
  return name
    .toLowerCase()
    .replace(PREFIX, '')
    .trim()
    .replace(VILLAGE_WORD, '')
    .split(/[^a-z0-9]+/)
    .map((word) => DIGITS.get(word) ?? word)
    .join('');
}

function isInRing(ring, x, y) {
  let inside = false;

  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[j];

    if (y1 > y !== y2 > y && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1) {
      inside = !inside;
    }
  }

  return inside;
}

export function isInside({ geometry }, lng, lat) {
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;

  return polygons.some(
    ([outside, ...holes]) => isInRing(outside, lng, lat) && !holes.some((hole) => isInRing(hole, lng, lat)),
  );
}

function editDistance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, index) => index);

  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];

    for (let j = 1; j <= b.length; j += 1) {
      next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }

    row = next;
  }

  return row[b.length];
}

/** The place with this name, also when only the way to write a number or the word for "village" differs. */
export function findPlace(places, name) {
  for (const toKey of [nameKey, looseKey]) {
    const same = places.filter((place) => toKey(place.name) === toKey(name));

    if (same.length) {
      return same.length === 1 ? same[0] : undefined;
    }
  }
}

/** The only place with a name that is close. This is a guess: Sukajaya can also be another place than Sukaraya. */
export function guessPlace(places, name) {
  const key = looseKey(name);
  const allowed = Math.floor(key.length / 5);
  const close = places.filter((place) => {
    const other = looseKey(place.name);

    // Numbers must be the same: Baru 1 is not Baru 2.
    return other.replace(/\D/g, '') === key.replace(/\D/g, '') && editDistance(other, key) <= allowed;
  });

  return close.length === 1 ? close[0] : undefined;
}

/** The code that most of the points have, or undefined. */
export function mostCommon(codes) {
  const counts = Object.values(Object.groupBy(codes, (code) => code)).sort((a, b) => b.length - a.length);

  return counts[0]?.length > (counts[1]?.length ?? 0) ? counts[0][0] : undefined;
}

function readAddress(listed, registered) {
  const address = cleanAddress(listed?.alamat_jalan);
  // When the two sources name another district, the address can be of the other place.
  const isHere = nameKey(listed?.kecamatan ?? '') === nameKey(registered.district);
  const isPlaceholder = !/[a-z]/i.test(address) || /operator sekolah/i.test(address);

  return isHere && !isPlaceholder ? address : '';
}

/**
 * One line of the CSV. An empty number means that the ministry has none: the schools of the Ministry of Religious
 * Affairs, such as MI and MTs, never have students or teachers here. Without students, the classes mean nothing.
 */
export function toRow({ npsn, registered, listed, detail }, { district, village, position, point }) {
  return {
    npsn,
    name: (listed?.nama ?? registered.name).trim().replace(/\s+/g, ' '),
    type: registered.type,
    status: registered.status === 'NEGERI' ? 'public' : 'private',
    district_code: district?.code ?? '',
    village_code: village?.code ?? '',
    village: registered.village,
    address: readAddress(listed, registered),
    accreditation: /^[ABC]$/.test(listed?.akreditasi ?? '') ? listed.akreditasi : '',
    students: detail?.students || '',
    classes: (detail?.students && detail.classes) || '',
    teachers: detail?.teachers || '',
    semester: detail?.semester ?? '',
    lat: position ? point.lat : '',
    lng: position ? point.lng : '',
    position,
  };
}

const PART_TIME = ['PKBM', 'SKB', 'Kursus'];

const OTHER_SEMESTER = 'from another semester';

/** Empties the numbers that cannot be right or are of another semester, and returns what it took out. */
export function hideDoubtful(row, semester) {
  const hide = (columns, reason) =>
    columns.map((column) => {
      const value = row[column];
      row[column] = '';

      return { npsn: row.npsn, name: row.name, type: row.type, column, value, reason };
    });

  // `semester` is the one that nearly all schools have. The totals of the site are of that one only.
  if (row.semester !== semester && (row.students || row.teachers)) {
    return hide(
      ['students', 'classes', 'teachers'].filter((column) => row[column]),
      OTHER_SEMESTER,
    );
  }

  if (row.classes && row.students / row.classes > 60) {
    return hide(['students', 'classes'], 'more than 60 students per class');
  }

  if (row.teachers && row.students / row.teachers > 100 && !PART_TIME.includes(row.type)) {
    return hide(['teachers'], 'more than 100 students per teacher');
  }

  return [];
}

export function toCsv(rows, columns = Object.keys(rows[0])) {
  const quote = (value) => (/[",\n]/.test(value) ? `"${String(value).replaceAll('"', '""')}"` : value);

  return [columns, ...rows.map((row) => columns.map((column) => row[column]))]
    .map((cells) => `${cells.map(quote).join(',')}\n`)
    .join('');
}
