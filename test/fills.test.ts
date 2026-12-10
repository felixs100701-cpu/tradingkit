/**
 * FIFO pairing must be quantity-aware: a one-fill-per-side loop throws away the
 * remainder of the larger fill, so scaling out of a position loses half of it
 * and leaves a misleading "still open" remainder.
 */
import { describe, it, expect } from "vitest";
import { pairFillsFifo, type PairableFill } from "../src/fills.js";

const T0 = new Date("2026-09-01T13:30:00Z").getTime();
const min = (n: number) => new Date(T0 + n * 60_000);

function fill(
  side: "BUY" | "SELL",
  qty: number,
  price: number,
  minute: number,
  commission = 0,
  row = 2,
): PairableFill {
  return { side, qty, price, time: min(minute), commission, row };
}

describe("pairFillsFifo", () => {
  it("pairs a 2-lot entry against two 1-lot exits (the lost-half regression)", () => {
    const { legs, unpaired } = pairFillsFifo([
      fill("BUY", 2, 20000, 0),
      fill("SELL", 1, 20010, 1),
      fill("SELL", 1, 20020, 2),
    ]);

    expect(legs).toHaveLength(2);
    expect(legs.map((l) => l.qty)).toEqual([1, 1]);
    expect(legs.map((l) => l.direction)).toEqual(["LONG", "LONG"]);
    expect(legs.map((l) => l.exit.price)).toEqual([20010, 20020]);
    expect(unpaired).toHaveLength(0);
  });

  it("splits the commission of a re-used fill pro-rata instead of charging it twice", () => {
    const { legs } = pairFillsFifo([
      fill("BUY", 2, 20000, 0, 4),
      fill("SELL", 1, 20010, 1, 1),
      fill("SELL", 1, 20020, 2, 1),
    ]);

    expect(legs.map((l) => l.fees)).toEqual([3, 3]);
    // The entry's 4 plus both exits' 1 each - never 4 on every leg.
    const totalFees = legs.reduce((sum, l) => sum + l.fees, 0);
    expect(totalFees).toBe(6);
  });

  it("pairs two 1-lot entries against one 2-lot exit", () => {
    const { legs, unpaired } = pairFillsFifo([
      fill("BUY", 1, 20000, 0),
      fill("BUY", 1, 20005, 1),
      fill("SELL", 2, 20020, 2),
    ]);

    expect(legs).toHaveLength(2);
    expect(legs.map((l) => l.qty)).toEqual([1, 1]);
    expect(legs.map((l) => l.entry.price)).toEqual([20000, 20005]);
    expect(unpaired).toHaveLength(0);
  });

  it("reports a leftover entry exactly once, with its remaining quantity", () => {
    const { legs, unpaired } = pairFillsFifo([
      fill("BUY", 3, 20000, 0, 0, 7),
      fill("SELL", 1, 20010, 1),
    ]);

    expect(legs).toHaveLength(1);
    expect(unpaired).toHaveLength(1);
    expect(unpaired[0].remaining).toBe(2);
    expect(unpaired[0].fill.row).toBe(7);
    expect(unpaired[0].fill.side).toBe("BUY");
  });

  it("marks a position opened by a SELL as SHORT", () => {
    const { legs } = pairFillsFifo([
      fill("SELL", 1, 20020, 0),
      fill("BUY", 1, 20000, 1),
    ]);

    expect(legs).toHaveLength(1);
    expect(legs[0].direction).toBe("SHORT");
    expect(legs[0].entry.price).toBe(20020);
    expect(legs[0].exit.price).toBe(20000);
  });

  it("drops a zero-quantity fill instead of looping forever", () => {
    const { legs, unpaired } = pairFillsFifo([
      fill("BUY", 0, 20000, 0),
      fill("BUY", 1, 20001, 1),
      fill("SELL", 1, 20010, 2),
    ]);

    expect(legs).toHaveLength(1);
    expect(legs[0].entry.price).toBe(20001);
    expect(unpaired).toHaveLength(0);
  });

  it("pairs a plain 1:1 round trip", () => {
    const { legs, unpaired } = pairFillsFifo([
      fill("BUY", 1, 20000, 0, 2),
      fill("SELL", 1, 20010, 1, 2),
    ]);

    expect(legs).toHaveLength(1);
    expect(legs[0].qty).toBe(1);
    expect(legs[0].fees).toBe(4);
    expect(unpaired).toHaveLength(0);
  });

  it("never produces NaN fees from a zero-quantity, zero-commission fill", () => {
    const { legs, unpaired } = pairFillsFifo([
      fill("BUY", 0, 20000, 0, 0),
      fill("SELL", 0, 20010, 1, 0),
    ]);

    expect(legs).toHaveLength(0);
    expect(unpaired).toHaveLength(0);
    for (const leg of legs) expect(Number.isNaN(leg.fees)).toBe(false);
  });
});
