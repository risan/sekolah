import { renameSync, writeFileSync } from 'node:fs';

/** Writes a file at once, so that a stop never leaves half a file. */
export function writeWhole(path, content) {
  writeFileSync(`${path}.part`, content);
  renameSync(`${path}.part`, path);
}
