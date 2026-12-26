/** The price of a cart in cents. Ten or more pieces of one item cost 10 % less. */
export function total(items) {
  return items.reduce((sum, { price, count }) => {
    const full = price * count;
    return sum + (count >= 10 ? Math.round(full * 0.9) : full);
  }, 0);
}
