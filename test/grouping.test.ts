/**
 * Scaled-entry grouping + streak tests.
 *
 * A regression here silently corrupts streaks and "trades today" counts, and
 * makes a trader who merely scaled into one idea look like they are
 * revenge-trading, so the contract is locked in here.
 */
import { describe, it, expect } from "vitest";
import {
  groupLayeredTrades,
  calculateStreak,
  type LayerableTrade,
} from "../src/grouping.js";

const t = (
  overrides: Partial<LayerableTrade> & { entryDate: Date },
): LayerableTrade => ({
  symbol: "NAS100",
  direction: "LONG",
  pnl: 100,
  status: "WIN",
  exitDate: null,
  setup: null,
  notes: null,
  ...overrides,
});

const at = (iso: string) => new Date(iso);

describe("groupLayeredTrades", () => {
  it("collapses same-symbol/direction fills within 15s into one idea", () => {
    // Newest-first, as callers pass it.
    const fills = [
      t({ entryDate: at("2026-06-06T10:00:10Z"), pnl: -30, status: "LOSS" }),
      t({ entryDate: at("2026-06-06T10:00:05Z"), pnl: -40, status: "LOSS" }),
      t({ entryDate: at("2026-06-06T10:00:00Z"), pnl: -50, status: "LOSS" }),
    ];
    const ideas = groupLayeredTrades(fills);
    expect(ideas).toHaveLength(1);
    expect(ideas[0].fills).toBe(3);
    expect(ideas[0].pnl).toBe(-120);
    expect(ideas[0].status).toBe("LOSS");
  });

  it("keeps fills more than 15s apart as separate ideas", () => {
    const fills = [
      t({ entryDate: at("2026-06-06T10:01:00Z") }),
      t({ entryDate: at("2026-06-06T10:00:00Z") }),
    ];
    expect(groupLayeredTrades(fills)).toHaveLength(2);
  });

  it("does not merge across different direction or symbol", () => {
    const fills = [
      t({ entryDate: at("2026-06-06T10:00:05Z"), direction: "SHORT" }),
      t({ entryDate: at("2026-06-06T10:00:00Z"), direction: "LONG" }),
    ];
    expect(groupLayeredTrades(fills)).toHaveLength(2);
  });

  it("treats a cluster with any open fill as still open (null pnl/status)", () => {
    const fills = [
      t({ entryDate: at("2026-06-06T10:00:05Z"), pnl: null, status: null }),
      t({ entryDate: at("2026-06-06T10:00:00Z"), pnl: 50, status: "WIN" }),
    ];
    const ideas = groupLayeredTrades(fills);
    expect(ideas).toHaveLength(1);
    expect(ideas[0].pnl).toBeNull();
    expect(ideas[0].status).toBeNull();
  });

  it("REVENGE FALSE-POSITIVE GUARD: a single 3-fill losing scale-in yields zero consecutive-loss pairs", () => {
    // Counted raw, these 3 LOSS fills form 2 back-to-back loss pairs, which a
    // revenge-trading check would hold against the trader.
    const fills = [
      t({ entryDate: at("2026-06-06T10:00:10Z"), pnl: -30, status: "LOSS" }),
      t({ entryDate: at("2026-06-06T10:00:05Z"), pnl: -40, status: "LOSS" }),
      t({ entryDate: at("2026-06-06T10:00:00Z"), pnl: -50, status: "LOSS" }),
    ];
    const ideas = groupLayeredTrades(fills);
    let revengePairs = 0;
    for (let i = 1; i < ideas.length; i++) {
      if (ideas[i].status === "LOSS" && ideas[i - 1].status === "LOSS") revengePairs++;
    }
    expect(revengePairs).toBe(0);
  });

  it("works on oldest-first input too", () => {
    const fills = [
      t({ entryDate: at("2026-06-06T10:00:00Z"), pnl: -50, status: "LOSS" }),
      t({ entryDate: at("2026-06-06T10:00:05Z"), pnl: -40, status: "LOSS" }),
      t({ entryDate: at("2026-06-06T10:00:10Z"), pnl: -30, status: "LOSS" }),
    ];
    const ideas = groupLayeredTrades(fills);
    expect(ideas).toHaveLength(1);
    expect(ideas[0].fills).toBe(3);
  });
});

describe("calculateStreak", () => {
  it("returns a positive count for a win streak (newest-first)", () => {
    expect(
      calculateStreak([{ status: "WIN" }, { status: "WIN" }, { status: "LOSS" }]),
    ).toBe(2);
  });

  it("returns a negative count for a loss streak", () => {
    expect(
      calculateStreak([{ status: "LOSS" }, { status: "LOSS" }, { status: "WIN" }]),
    ).toBe(-2);
  });

  it("returns 0 for an empty list", () => {
    expect(calculateStreak([])).toBe(0);
  });

  it("counts a layered losing scale-in as ONE loss, not three", () => {
    const fills = [
      t({ entryDate: at("2026-06-06T10:00:10Z"), pnl: -30, status: "LOSS" }),
      t({ entryDate: at("2026-06-06T10:00:05Z"), pnl: -40, status: "LOSS" }),
      t({ entryDate: at("2026-06-06T10:00:00Z"), pnl: -50, status: "LOSS" }),
    ];
    expect(calculateStreak(groupLayeredTrades(fills))).toBe(-1);
  });
});
