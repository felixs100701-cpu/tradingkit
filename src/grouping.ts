/**
 * Scaled-entry grouping.
 *
 * A layered (scaled) entry is ONE trade idea executed as several small fills:
 * same symbol and direction, opened within a few seconds of each other at
 * slightly different prices. Many brokers and APIs report each fill as its own
 * trade, so a single idea like a 5 x 0.3 lot NDX long shows up as 5 separate
 * wins. Left raw, that inflates streaks, win rates and trade counts.
 *
 * groupLayeredTrades() collapses consecutive fills into one idea for
 * statistics and coaching; your raw records stay untouched.
 */

export type LayerableTrade = {
  symbol: string;
  direction: string;
  pnl: number | null;
  status: string | null;
  entryDate: Date;
  exitDate?: Date | null;
  setup?: string | null;
  notes?: string | null;
};

export type TradeIdea = {
  symbol: string;
  direction: string;
  pnl: number | null;
  status: string | null;
  setup: string | null;
  notes: string | null;
  entryDate: Date;
  // Latest exit date across the idea's fills, or null when none of them has
  // one.
  exitDate: Date | null;
  fills: number;
  lastEntryDate: Date;
};

const LAYER_WINDOW_MS = 15_000;

/**
 * Collapse consecutive same-symbol/direction fills (each within
 * LAYER_WINDOW_MS = 15 s of the previous one) into single trade ideas. Pass
 * the trades sorted by entry date, newest-first (as calculateStreak expects)
 * or oldest-first.
 *
 * A grouped idea's pnl is the net of its fills, or null while any fill is
 * still open (pnl null). Its status is WIN or LOSS by that net, or null when it
 * nets to exactly 0 or is still open. A single fill keeps its own pnl and
 * status.
 */
export function groupLayeredTrades(trades: LayerableTrade[]): TradeIdea[] {
  const ideas: TradeIdea[] = [];
  let i = 0;
  while (i < trades.length) {
    const anchor = trades[i];
    const cluster: LayerableTrade[] = [anchor];
    let j = i + 1;
    while (
      j < trades.length &&
      trades[j].symbol === anchor.symbol &&
      trades[j].direction === anchor.direction &&
      Math.abs(
        new Date(trades[j - 1].entryDate).getTime() -
          new Date(trades[j].entryDate).getTime()
      ) <= LAYER_WINDOW_MS
    ) {
      cluster.push(trades[j]);
      j++;
    }
    if (cluster.length === 1) {
      ideas.push({
        symbol: anchor.symbol,
        direction: anchor.direction,
        pnl: anchor.pnl,
        status: anchor.status,
        setup: anchor.setup ?? null,
        notes: anchor.notes ?? null,
        entryDate: anchor.entryDate,
        exitDate: anchor.exitDate ?? null,
        fills: 1,
        lastEntryDate: anchor.entryDate,
      });
    } else {
      const times = cluster.map((c) => new Date(c.entryDate).getTime());
      const exitTimes = cluster
        .map((c) => (c.exitDate ? new Date(c.exitDate).getTime() : null))
        .filter((t): t is number => t != null && !Number.isNaN(t));
      const anyOpen = cluster.some((c) => c.pnl == null);
      const netPnl = anyOpen
        ? null
        : cluster.reduce((s, c) => s + (c.pnl || 0), 0);
      ideas.push({
        symbol: anchor.symbol,
        direction: anchor.direction,
        fills: cluster.length,
        pnl: netPnl,
        status:
          netPnl == null ? null : netPnl > 0 ? "WIN" : netPnl < 0 ? "LOSS" : null,
        setup: cluster.find((c) => c.setup)?.setup ?? null,
        notes: cluster.find((c) => c.notes)?.notes ?? null,
        entryDate: new Date(Math.min(...times)),
        exitDate: exitTimes.length > 0 ? new Date(Math.max(...exitTimes)) : null,
        lastEntryDate: new Date(Math.max(...times)),
      });
    }
    i = j;
  }
  return ideas;
}

/**
 * Current streak from a newest-first list. Positive = win streak, negative =
 * loss streak. Pass idea-grouped trades, not raw fills, or a single scale-in
 * reads as N consecutive wins/losses.
 */
export function calculateStreak(trades: { status: string | null }[]): number {
  if (trades.length === 0) return 0;
  let streak = 0;
  const direction = trades[0].status === "WIN" ? "WIN" : "LOSS";
  for (const trade of trades) {
    if (trade.status === direction) streak++;
    else break;
  }
  return direction === "WIN" ? streak : -streak;
}
