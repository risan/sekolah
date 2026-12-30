/** Does the task for every item, some at a time. After a failure it starts nothing new, and waits for what is running. */
export async function mapInTurn(items, atOnce, task) {
  const results = [];
  const queue = items.entries();
  let failed = false;

  const workers = await Promise.allSettled(
    Array.from({ length: atOnce }, async () => {
      for (const [index, item] of queue) {
        if (failed) {
          return;
        }

        try {
          results[index] = await task(item);
        } catch (error) {
          failed = true;
          throw error;
        }
      }
    }),
  );
  const failure = workers.find(({ status }) => status === 'rejected');

  if (failure) {
    throw failure.reason;
  }

  return results;
}
