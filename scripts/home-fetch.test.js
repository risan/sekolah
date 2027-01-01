import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

const identity = {
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.com',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.com',
  GIT_CONFIG_GLOBAL: '/dev/null',
};

// A box with a clone of the repository in a folder, and a fetcher that writes the totals it gets from the test.
function makeBox(t) {
  const root = mkdtempSync(path.join(tmpdir(), 'home-fetch-'));
  const [origin, box, other, bin] = ['origin', 'box', 'other', 'bin'].map((name) => path.join(root, name));
  const env = { ...identity, PATH: `${bin}:${process.env.PATH}` };
  const git = (cwd, ...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio: 'pipe' });

  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(bin);
  git(root, 'init', '--quiet', '--bare', '-b', 'main', origin);
  git(root, 'clone', '--quiet', origin, other);
  mkdirSync(path.join(other, 'scripts'));
  mkdirSync(path.join(other, 'data'));
  writeFileSync(path.join(other, 'data/madrasah.csv'), 'old\n');
  copyFileSync(new URL('./home-fetch.sh', import.meta.url), path.join(other, 'scripts/home-fetch.sh'));
  git(other, 'add', '.');
  git(other, 'commit', '--quiet', '-m', 'Start');
  git(other, 'push', '--quiet', 'origin', 'main');
  git(root, 'clone', '--quiet', origin, box);

  const run = (csv, exitCode = 0) => {
    writeFileSync(
      path.join(bin, 'sekolah-fetch'),
      `#!/bin/sh\necho "$*" >> "${root}/calls"\nprintf '%s\\n' "${csv}" > data/madrasah.csv\nexit ${exitCode}\n`,
    );
    chmodSync(path.join(bin, 'sekolah-fetch'), 0o755);

    return spawnSync('sh', ['scripts/home-fetch.sh'], { cwd: box, env }).status;
  };
  const published = () => git(origin, 'show', 'main:data/madrasah.csv').trim();
  const calls = () => readFileSync(path.join(root, 'calls'), 'utf8').trim();

  return { box, other, git, run, published, calls };
}

test('new totals are pushed once, and a failed run ends as failed', (t) => {
  const { run, published, calls } = makeBox(t);

  assert.equal(run('one'), 0);
  assert.equal(published(), 'one');
  assert.equal(calls(), 'madrasah');
  assert.equal(run('one'), 0);
  assert.equal(run('two', 1), 1);
  assert.equal(published(), 'two');
});

test('files and commits of an interrupted run do not stop the next one, also after a push from GitHub', (t) => {
  const { box, other, git, run, published } = makeBox(t);

  writeFileSync(path.join(box, 'data/madrasah.csv'), 'from home\n');
  git(box, 'commit', '--quiet', '-am', 'Not pushed');
  writeFileSync(path.join(other, 'data/madrasah.csv'), 'from GitHub\n');
  git(other, 'commit', '--quiet', '-am', 'GitHub');
  git(other, 'push', '--quiet', 'origin', 'main');

  assert.equal(run('three'), 0);
  assert.equal(published(), 'three');
});
