// The files of the search, at build time. search.js reads them.
import { regions, schoolsOf } from './data.js';
import { buildIndex } from './search.js';

const compact = ({ code }) => schoolsOf(code).map(({ npsn, name, type }) => [npsn, name, type, code]);

let files;

function indexFiles() {
  if (!files) {
    const schools = regions.flatMap(compact);
    const index = buildIndex(schools.map(([npsn, name]) => ({ npsn, name })));

    files = { ...index, schools };
  }

  return files;
}

export const fileNames = () => ['index', ...indexFiles().files.keys()];

export function fileJson(name) {
  const { files: lists, common, schools } = indexFiles();

  return name === 'index'
    ? { sizes: Object.fromEntries([...lists].map(([start, indexes]) => [start, indexes.length])), common }
    : lists.get(name).map((index) => schools[index]);
}

export const regionFileJson = compact;
