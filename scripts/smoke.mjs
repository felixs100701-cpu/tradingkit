// Runs the README examples against the built package in dist/. CI runs it on
// every supported Node.js version, including the one the test runner does not
// support.
import assert from "node:assert/strict";
import {
  FUTURES_SYMBOLS,
  calcGrossWithCurrency,
  calcPnl,
  calculateStreak,
  fxWeekendReopen,
  getFuturesSpecs,
  getSettlementCurrency,
  groupLayeredTrades,
  isKnownInstrument,
  looksLikeHtml,
  marketSessionId,
  marketSessionLabel,
  normalizeSymbol,
  nyseHoliday,
  pairFillsFifo,
  parseHtmlReport,
  resolveFuturesContract,
} from "../dist/index.js";

// PnL
assert.equal(calcPnl("XAUUSD", "LONG", 2000, 2001, 1), 100);
assert.equal(calcPnl("NQ", "LONG", 20000, 20010, 1), 200);
assert.equal(calcPnl("NAS100", "LONG", 20000, 20010, 1), 10);
assert.equal(calcPnl("BTCUSD", "SHORT", 51000, 50000, 2, 10), 1990);
assert.equal(calcPnl("DE40", "SHORT", 25500, 25440, 10), 600);
assert.equal(getSettlementCurrency("DE40"), "EUR");
assert.deepEqual(calcGrossWithCurrency("FDAX", "LONG", 18000, 18100, 1), { gross: 2500, currency: "EUR" });
assert.equal(isKnownInstrument("NAS100"), true);
assert.equal(isKnownInstrument("USDSEK"), false);

// Futures
assert.deepEqual(getFuturesSpecs("MNQU6"), { exchange: "CME", tickSize: 0.25, tickValue: 0.5, contractSize: 2 });
assert.deepEqual(resolveFuturesContract("MNQU26"), { spec: FUTURES_SYMBOLS.MNQ, contractMonth: "U26" });
assert.equal(resolveFuturesContract("ESX50"), null);
assert.equal(Object.keys(FUTURES_SYMBOLS).length, 51);

// FIFO fill pairing
const at = (minute) => new Date(Date.UTC(2026, 8, 1, 13, 30 + minute));
const { legs, unpaired } = pairFillsFifo([
  { side: "BUY", qty: 2, price: 20000, time: at(0), commission: 4, row: 1 },
  { side: "SELL", qty: 1, price: 20010, time: at(1), commission: 1, row: 2 },
  { side: "SELL", qty: 1, price: 20020, time: at(2), commission: 1, row: 3 },
]);
assert.deepEqual(
  legs.map((l) => [l.direction, l.qty, l.exit.price, l.fees]),
  [["LONG", 1, 20010, 3], ["LONG", 1, 20020, 3]],
);
assert.deepEqual(unpaired, []);

// Scaled entries and streaks
const trades = [
  { symbol: "NAS100", direction: "LONG", pnl: -30, status: "LOSS", entryDate: new Date("2026-06-06T10:00:10Z") },
  { symbol: "NAS100", direction: "LONG", pnl: -40, status: "LOSS", entryDate: new Date("2026-06-06T10:00:05Z") },
  { symbol: "NAS100", direction: "LONG", pnl: -50, status: "LOSS", entryDate: new Date("2026-06-06T10:00:00Z") },
];
const ideas = groupLayeredTrades(trades);
assert.equal(ideas.length, 1);
assert.equal(ideas[0].fills, 3);
assert.equal(ideas[0].pnl, -120);
assert.equal(ideas[0].status, "LOSS");
assert.equal(calculateStreak(ideas), -1);
assert.equal(calculateStreak(trades), -3);

// Market sessions and holidays
assert.equal(marketSessionId(new Date("2026-06-06T08:00:00Z")), "london");
assert.equal(marketSessionLabel(new Date("2026-06-06T13:00:00Z")), "New York");
assert.equal(nyseHoliday(new Date("2026-11-26T15:00:00Z")), "Thanksgiving Day");
assert.equal(fxWeekendReopen(new Date("2026-12-05T12:00:00Z"))?.toISOString(), "2026-12-06T22:00:00.000Z");

// MetaTrader 4 statement (minimal)
const statement = `<html><body><table>
<tr><td>Ticket</td><td>Open Time</td><td>Type</td><td>Size</td><td>Item</td><td>Price</td><td>S / L</td><td>T / P</td><td>Close Time</td><td>Price</td><td>Commission</td><td>Taxes</td><td>Swap</td><td>Profit</td></tr>
<tr><td>1</td><td>2026.07.01 10:00:00</td><td>buy</td><td>0.50</td><td>eurusd</td><td>1.08000</td><td>0</td><td>0</td><td>2026.07.01 12:00:00</td><td>1.08500</td><td>-3.50</td><td>0.00</td><td>0.00</td><td>250.00</td></tr>
</table></body></html>`;
assert.equal(looksLikeHtml(statement), true);
const report = parseHtmlReport(statement);
assert.deepEqual(report.headers.slice(0, 6), ["Ticket", "Open Time", "Type", "Size", "Item", "Price"]);
assert.equal(report.rows.length, 1);
assert.equal(report.rows[0][13], "250.00");

// Symbols
assert.equal(normalizeSymbol("NAS100"), "NDX");
assert.equal(normalizeSymbol("US100"), "NDX");
assert.equal(normalizeSymbol("eur/usd"), "EURUSD");
assert.equal(normalizeSymbol("XAUUSDc"), "XAUUSD");

console.log("smoke: all README examples hold");
