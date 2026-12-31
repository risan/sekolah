// Finds a school by its name or number in small files, because all names together are too big for a browser.
// Runs both at build time, to make the files, and in the browser.

const SHORT = new Map([
  ['sdn', ['sd', 'negeri']],
  ['smpn', ['smp', 'negeri']],
  ['sman', ['sma', 'negeri']],
  ['smkn', ['smk', 'negeri']],
  ['min', ['mi', 'negeri']],
  ['mtsn', ['mts', 'negeri']],
  ['man', ['ma', 'negeri']],
  ['tkn', ['tk', 'negeri']],
  ['slbn', ['slb', 'negeri']],
  ['sds', ['sd']],
  ['smps', ['smp']],
  ['smas', ['sma']],
  ['smks', ['smk']],
  ['mis', ['mi']],
  ['mtss', ['mts']],
  ['mas', ['ma']],
  ['kabupaten', ['kab']],
]);
/** The national number of a school: "20219327", "P9999001" or "NP822818". */
export const NPSN = /^[A-Z\d]{8}$/;
const NUMBER = /^[a-z]{0,2}\d{6,8}$/;

/** The words of a name, the same for "SDN 01 Melong" and "SD Negeri 1 Melong". */
export const wordsOf = (text) =>
  text
    .toLowerCase()
    .replace(/['`’.]/g, '')
    .replace(/\b(sd|smp|sma|smk|mts|mi|ma|tk)(n?)(\d{1,3})\b/g, '$1$2 $3')
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .flatMap((word) => SHORT.get(word) ?? [/^\d{1,4}$/.test(word) ? String(Number(word)) : word]);

const isIndexed = (word) => NUMBER.test(word) || (word.length >= 3 && !/^\d+$/.test(word));

/**
 * The files by the start of a word, with the schools that have such a word. A file with too many schools is split by one
 * more letter: the biggest parts get a file of their own. The words of more than `tooMany` schools get none.
 */
export function buildIndex(schools, { most = 1500, tooMany = 6000 } = {}) {
  const found = new Map();

  schools.forEach(({ npsn, name }, index) => {
    for (const word of new Set([npsn.toLowerCase(), ...wordsOf(name).filter(isIndexed)])) {
      if (!found.has(word)) {
        found.set(word, []);
      }

      found.get(word).push(index);
    }
  });

  const common = [...found].filter(([, indexes]) => indexes.length > tooMany).map(([word]) => word);
  common.forEach((word) => found.delete(word));

  const files = new Map();
  const together = (words) => new Set(words.flatMap((word) => found.get(word)));

  function split(start, words) {
    const parts = Object.values(
      Object.groupBy(
        words.filter((word) => word.length > start.length),
        (word) => word[start.length],
      ),
    )
      .map((part) => ({ part, size: together(part).size }))
      .sort((a, b) => b.size - a.size);
    let rest = words;

    while (parts.length && together(rest).size > most) {
      const { part } = parts.shift();
      const own = new Set(part);

      split(part[0].slice(0, start.length + 1), part);
      rest = rest.filter((word) => !own.has(word));
    }

    if (rest.length) {
      files.set(start, [...together(rest)]);
    }
  }

  for (const [start, words] of Map.groupBy(found.keys(), (word) => word.slice(0, 3))) {
    split(start, words);
  }

  return { files, common };
}

// A number or a type is a whole word: "1" is not 10, and MA is not Malang.
const WHOLE = /^(?:\d{1,4}|sd|smp|sma|smk|mts|mi|ma|tk)$/;
const fits = (word, other) => (WHOLE.test(word) ? other === word : other.startsWith(word));

/** All files with words that start with this one. */
function filesOf(word, sizes) {
  const longer = Object.keys(sizes).filter((start) => start.length > word.length && start.startsWith(word));

  for (let length = word.length; length >= 3; length -= 1) {
    if (Object.hasOwn(sizes, word.slice(0, length))) {
      return [word.slice(0, length), ...longer];
    }
  }

  return longer;
}

const MOST_REGIONS = 8;
// About the size of a region, to compare it with the other files.
const REGION_SIZE = 1000;
const MOST_SCHOOLS = 9000;

/**
 * Looks up a school. Each word is in the name of the school or of its region, and at least one is in its own name.
 * `load` gets a file: a list of [number, name, type, region code]. The answer has all schools, or it is `needsMore`.
 */
export async function findSchools(text, { sizes, common }, regions, load) {
  const words = wordsOf(text);
  const none = { schools: [], needsMore: false };
  const names = new Map(regions.map((region) => [region.code, wordsOf(region.name)]));
  // The files do not have the common words, and "neger" can still become one.
  const isOpen = (word) => [...common, ...SHORT.keys()].some((known) => known.startsWith(word));
  const choices = words
    .filter((word) => isIndexed(word) && !isOpen(word))
    .map((word) => {
      const files = filesOf(word, sizes);
      const places = regions.filter(({ code }) => names.get(code).some((other) => fits(word, other)));

      return {
        files: [...files, ...(words.length > 1 ? places.map(({ code }) => `daerah/${code}`) : [])],
        places: places.length,
        size: files.reduce((total, file) => total + sizes[file], 0) + places.length * REGION_SIZE,
      };
    });

  if (!words.length || choices.some(({ files }) => !files.length)) {
    return none;
  }

  // Every school that fits has each of the words, so the files of one word are enough.
  const best = choices
    .filter(({ places, size }) => places <= MOST_REGIONS && size <= MOST_SCHOOLS)
    .sort((a, b) => a.size - b.size)[0];

  if (!best) {
    return { schools: [], needsMore: true };
  }

  const lists = await Promise.all(best.files.map(load));
  const schools = new Map(
    lists
      .flat()
      .map(([npsn, name, type, code]) => ({ npsn, name, type, code, own: [npsn.toLowerCase(), ...wordsOf(name)] }))
      .filter(
        ({ own, code }) =>
          words.every((word) => [...own, ...names.get(code)].some((other) => fits(word, other))) &&
          words.some((word) => own.some((other) => fits(word, other))),
      )
      .map((school) => [school.npsn, school]),
  );
  // The names with the fewest other words first: "SMAN 3" before "SMAN 3 Something Else".
  const extra = ({ own }) => own.filter((other) => !words.includes(other)).length;

  return {
    schools: [...schools.values()]
      .sort((a, b) => extra(a) - extra(b) || a.name.localeCompare(b.name) || a.npsn.localeCompare(b.npsn))
      .map(({ npsn, name, type, code }) => ({ npsn, name, type, code })),
    needsMore: false,
  };
}
