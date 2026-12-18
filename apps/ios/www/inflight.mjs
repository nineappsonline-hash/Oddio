export function createRequestCoordinator() {
  const pending = new Map();
  let epoch = 0;
  return {
    read(key, fn) {
      const scoped = epoch + ':' + key;
      if (pending.has(scoped)) return pending.get(scoped);
      const promise = Promise.resolve()
        .then(fn)
        .finally(() => pending.delete(scoped));
      pending.set(scoped, promise);
      return promise;
    },
    invalidate() {
      epoch++;
      pending.clear();
    },
  };
}
