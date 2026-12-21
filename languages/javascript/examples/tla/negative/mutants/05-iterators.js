// Faithful mutant of examples/lib/05-iterators.js for negative TLA-ts testing.
// Seeded bug: inorderIter descends right before left, yielding keys in reverse order.

/** co-style driver: runs a generator that yields promises. */
export function run(genFn, ...args) {
  return new Promise((resolve, reject) => {
    const it = genFn(...args);
    const step = (method, arg) => {
      let r;
      try {
        r = it[method](arg);
      } catch (e) {
        reject(e);
        return;
      }
      if (r.done) {
        resolve(r.value);
        return;
      }
      Promise.resolve(r.value).then(
        (v) => step('next', v),
        (e) => step('throw', e),
      );
    };
    step('next');
  });
}

/** Lazy take without helpers. */
export const take = function* take(iterable, n) {
  if (n <= 0) return;
  for (const x of iterable) {
    yield x;
    if (--n === 0) return;
  }
};

/** In-order traversal: recursive generator (O(h) delegation per element). */
export const inorderRecursive = function* inorderRecursive(node) {
  if (!node) return;
  yield* inorderRecursive(node.left);
  yield node.key;
  yield* inorderRecursive(node.right);
};

/** In-order traversal with an explicit stack (seeded bug: right/left swapped). */
export const inorderIter = function* inorderIter(root, visit = () => {}) {
  const stack = [];
  let x = root;
  while (stack.length > 0 || x) {
    while (x) {
      visit(x);
      stack.push(x);
      x = x.right;
    }
    x = stack.pop();
    yield x.key;
    x = x.right;
  }
};

/** Unbalanced BST insertion; duplicates go right. */
export function bstInsert(root, key) {
  if (!root) return { key, left: null, right: null };
  if (key < root.key) root.left = bstInsert(root.left, key);
  else root.right = bstInsert(root.right, key);
  return root;
}
