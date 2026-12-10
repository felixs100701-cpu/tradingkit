/**
 * FIFO pairing of raw broker fills (executions) into round-trip legs.
 * Quantity-aware: partial fills, scale-ins and scale-outs are matched by their
 * remaining quantity.
 */

export interface PairableFill {
  side: "BUY" | "SELL";
  qty: number;
  price: number;
  time: Date;
  /** Commission charged for the whole fill, as a positive cost. */
  commission: number;
  /** Your own reference for the fill, e.g. its row in an export. Not used for matching. */
  row: number;
}

export interface PairedLeg {
  entry: PairableFill;
  exit: PairableFill;
  qty: number;
  direction: "LONG" | "SHORT";
  fees: number;
}

/**
 * Pair BUY and SELL fills first in, first out. Pass the fills in chronological
 * order.
 *
 * Each fill keeps a remaining quantity and stays at the head of its queue until
 * it is used up, so scaling out of a 2-lot entry with two 1-lot exits yields
 * two legs instead of one leg plus an "open" remainder. Commission is split
 * pro-rata by the paired quantity, so a fill used across several legs is never
 * charged twice; each leg's fees are rounded to cents. A leg is LONG when its
 * buy is not later than its sell, SHORT otherwise. Fills that could not be
 * paired come back in `unpaired` with their remaining quantity.
 */
export function pairFillsFifo(fills: PairableFill[]): {
  legs: PairedLeg[];
  unpaired: { fill: PairableFill; remaining: number }[];
} {
  interface Cursor {
    fill: PairableFill;
    remaining: number;
  }
  const buys: Cursor[] = [];
  const sells: Cursor[] = [];
  for (const fill of fills) {
    const cursor = { fill, remaining: fill.qty };
    (fill.side === "BUY" ? buys : sells).push(cursor);
  }

  const legs: PairedLeg[] = [];

  // Commission belongs to the whole fill, so a fill used across several legs
  // contributes only the share of it that this leg consumed.
  const share = (f: PairableFill, used: number) =>
    f.qty > 0 ? (f.commission * used) / f.qty : 0;

  while (buys.length > 0 && sells.length > 0) {
    // Drop exhausted heads first. This is also what keeps a zero or NaN quantity
    // (e.g. from a malformed import cell) from spinning forever: such a fill can
    // never shrink, so it is removed instead of being paired for 0 lots.
    if (!(buys[0].remaining > 1e-9)) {
      buys.shift();
      continue;
    }
    if (!(sells[0].remaining > 1e-9)) {
      sells.shift();
      continue;
    }

    const buyHead = buys[0];
    const sellHead = sells[0];
    const isLong = buyHead.fill.time <= sellHead.fill.time;
    const entryCur = isLong ? buyHead : sellHead;
    const exitCur = isLong ? sellHead : buyHead;
    const q = Math.min(buyHead.remaining, sellHead.remaining);
    const fees =
      Math.round((share(entryCur.fill, q) + share(exitCur.fill, q)) * 100) / 100;

    legs.push({
      entry: entryCur.fill,
      exit: exitCur.fill,
      qty: q,
      direction: isLong ? "LONG" : "SHORT",
      fees,
    });

    buyHead.remaining -= q;
    sellHead.remaining -= q;
    if (!(buyHead.remaining > 1e-9)) buys.shift();
    if (!(sellHead.remaining > 1e-9)) sells.shift();
  }

  const unpaired = [...buys, ...sells]
    .filter((c) => c.remaining > 1e-9)
    .map((c) => ({ fill: c.fill, remaining: c.remaining }));

  return { legs, unpaired };
}
