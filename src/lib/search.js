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
]);
const NUMBER = /^[a-z]?\d{6,8}$/;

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

/** The file with a whole word, or undefined. */
function fileOf(word, sizes) {
  for (let length = word.length; length >= 3; length -= 1) {
    if (word.slice(0, length) in sizes) {
      return word.slice(0, length);
    }
  }
}

const isPlace = (word) => !['kab', 'kota'].includes(word);

// A number or a type is a whole word: "1" is not 10, and MA is not Malang.
const WHOLE = /^(?:\d{1,4}|sd|smp|sma|smk|mts|mi|ma|tk)$/;
const fits = (word, other) => (WHOLE.test(word) ? other === word : other.startsWith(word));

/** The regions that have the most words of the search in their name, such as three of them for "Bandung". */
export function regionsFor(words, regions) {
  const scored = regions.map((region) => {
    const own = wordsOf(region.name).filter(isPlace);

    return { region, matched: words.filter((word) => word.length >= 4 && own.some((other) => fits(word, other))) };
  });
  const most = Math.max(...scored.map(({ matched }) => matched.length));

  return most ? scored.filter(({ matched }) => matched.length === most) : [];
}

const MOST_REGIONS = 8;

/**
 * Looks up a school. `load` gets a file: a list of [number, name, type, region code]. Without a word that only some
 * schools have, the answer is `needsMore`. `isPartial` is true when a longer word can find more schools.
 */
export async function findSchools(text, { sizes, common }, regions, load) {
  const words = wordsOf(text);
  const names = new Map(regions.map((region) => [region.code, wordsOf(region.name)]));
  const places = regionsFor(words, regions);
  const placeWords = new Set(places.flatMap(({ matched }) => matched));
  const usable = words.filter((word) => isIndexed(word) && !common.includes(word) && fileOf(word, sizes));
  const isKnown = (word) => !isIndexed(word) || common.includes(word) || usable.includes(word) || placeWords.has(word);

  if (!words.length || !words.every(isKnown)) {
    return { schools: [], needsMore: words.length > 0 && words.at(-1).length < 3, isPartial: false };
  }

  const smallest = (list) => list.sort((a, b) => sizes[fileOf(a, sizes)] - sizes[fileOf(b, sizes)])[0];
  // Every school with a word that is in no region has it in its own name, so one file is enough.
  const sure = smallest(usable.filter((word) => !placeWords.has(word)));
  const word = sure ?? smallest(usable);
  const usesPlaces = !sure && places.length > 0 && places.length <= MOST_REGIONS && words.length > placeWords.size;

  if (!word && !usesPlaces) {
    return { schools: [], needsMore: true, isPartial: false };
  }

  const lists = await Promise.all([
    ...(word ? [load(fileOf(word, sizes))] : []),
    ...(usesPlaces ? places.map(({ region }) => load(`daerah/${region.code}`)) : []),
  ]);
  const schools = new Map(
    lists
      .flat()
      .map(([npsn, name, type, code]) => ({ npsn, name, type, code, own: [npsn.toLowerCase(), ...wordsOf(name)] }))
      .filter(({ own, code }) =>
        words.every((wanted) => [...own, ...names.get(code)].some((other) => fits(wanted, other))),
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
    // The rest of a word that is not finished can be in other files.
    isPartial:
      Boolean(word) && Object.keys(sizes).some((start) => start.length > word.length && start.startsWith(word)),
  };
}
