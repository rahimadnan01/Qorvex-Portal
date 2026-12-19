/** Group simultaneous reads for at most 6 ms. No results survive a batch.
 * Each callback must return one value per input in the same order.
 */
module.exports = function batch(fetch, key = () => "") {
  const queues = new Map();
  async function flush(k, queue) {
    queues.delete(k);
    clearTimeout(queue.timer);
    try {
      const results = await fetch(queue.map((entry) => entry.input));
      if (results.length !== queue.length) throw Error("Invalid batch length");
      queue.forEach((entry, i) => entry.resolve(results[i]));
    } catch (error) {
      queue.forEach((entry) => entry.reject(error));
    }
  }
  return (input) =>
    new Promise((resolve, reject) => {
      const k = key(input);
      let queue = queues.get(k);
      if (!queue) {
        queue = [];
        queues.set(k, queue);
        queue.timer = setTimeout(() => flush(k, queue), 6);
      }
      queue.push({ input, resolve, reject });
      if (queue.length >= 64) void flush(k, queue);
    });
};
