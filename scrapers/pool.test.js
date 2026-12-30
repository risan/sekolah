import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mapInTurn } from './pool.js';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('keeps the order', async () => {
  assert.deepEqual(await mapInTurn([30, 1, 10], 2, (ms) => wait(ms).then(() => ms)), [30, 1, 10]);
});

test('starts nothing new after a failure, and waits for what is running', async () => {
  const done = [];
  const task = async (item) => {
    await wait(item === 0 ? 1 : 20);

    if (item === 0) {
      throw new Error('no');
    }

    done.push(item);
  };

  await assert.rejects(mapInTurn([0, 1, 2, 3, 4, 5], 3, task), /no/);
  assert.deepEqual(done, [1, 2]);
});
