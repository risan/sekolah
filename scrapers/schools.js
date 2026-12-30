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

/** The schools on the register page of one district. */
export function parseRegister(html) {
  const announced = plainText(html).match(/Menampilkan ([\d.]+) (?:satuan pendidikan|sekolah)/);

  if (!announced) {
    throw new Error('The register page does not say how many schools it has');
  }

  const schools = [...html.matchAll(/<tr[\s\S]*?<\/tr>/g)]
    .map(([row]) => [...row.matchAll(/<td[\s\S]*?<\/td>/g)].map(([cell]) => plainText(cell)))
    .filter((cells) => cells.length === 7)
    .map(([, npsn, , type, status, , village]) => ({ npsn, type, status, village }));

  if (schools.length !== Number(announced[1].replaceAll('.', ''))) {
    throw new Error(`The register page says ${announced[1]} schools, but has ${schools.length}`);
  }

  return schools;
}

/** An address, without the phone number that some schools write in it. */
export function cleanAddress(address) {
  return (address ?? '')
    .replace(/\b(?:telp|tlp|telepon|hp|wa)\b[.:\s]*[\d+(][\d\s()-]{6,}/gi, ' ')
    .replace(/(?:\+62|\b0)[\d-]{8,}/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function nameKey(name) {
  return name
    .toLowerCase()
    .replace(/^(kec|kel|desa)\b\.?/, '')
    .replace(/[^a-z0-9]/g, '');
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

/** The code of the village around a point, or undefined outside all of them. */
export function villageAt(villages, lng, lat) {
  return villages.find(({ geometry }) => {
    const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;

    return polygons.some(
      ([outside, ...holes]) => isInRing(outside, lng, lat) && !holes.some((hole) => isInRing(hole, lng, lat)),
    );
  })?.properties.c;
}

/**
 * One line of the CSV. An empty number means that the ministry has none: the schools of the Ministry of Religious
 * Affairs, such as MI and MTs, never have students or teachers here. Phone numbers and email addresses are left out,
 * because many are private ones.
 */
export function toRow({ listed, detail, registered, village, villages }) {
  const [school] = detail.sekolah;
  const [students] = detail.rasio_siswa;
  const [staff] = detail.ptk;
  const studentCount = students?.jml_pd || '';
  const teacherCount = staff ? staff.ptk_guru_l + staff.ptk_guru_p || '' : '';
  const isPlaced = school.lintang && school.bujur && villageAt(villages, school.bujur, school.lintang) === village;

  return {
    npsn: listed.npsn,
    name: listed.nama.trim().replace(/\s+/g, ' '),
    type: registered.type,
    status: registered.status === 'NEGERI' ? 'public' : 'private',
    village_code: village,
    address: cleanAddress(listed.alamat_jalan),
    accreditation: /^[ABC]$/.test(listed.akreditasi ?? '') ? listed.akreditasi : '',
    students: studentCount,
    classes: (studentCount && students.jml_rombel) || '',
    teachers: teacherCount,
    semester: school.semester_id,
    lat: isPlaced ? school.lintang.toFixed(5) : '',
    lng: isPlaced ? school.bujur.toFixed(5) : '',
  };
}

export function toCsv(rows) {
  const quote = (value) => (/[",\n]/.test(value) ? `"${String(value).replaceAll('"', '""')}"` : value);

  return [Object.keys(rows[0]), ...rows.map(Object.values)].map((cells) => `${cells.map(quote).join(',')}\n`).join('');
}
