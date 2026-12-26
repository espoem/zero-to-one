export type Primitive = null | boolean | number | string;

/** The operator `==` of expressions: no case for strings, and numbers when the types differ. */
export function looseEquals(left: Primitive, right: Primitive): boolean {
  if (typeof left === 'string' && typeof right === 'string') {
    return left.toLowerCase() === right.toLowerCase();
  }
  return typeof left === typeof right && left !== null && right !== null
    ? left === right
    : Number(left) === Number(right);
}

/** The value that an `if` sees. A text around the expression makes it a string that is not empty. */
export function isTruthy(value: Primitive): boolean {
  return Boolean(value);
}
