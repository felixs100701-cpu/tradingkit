# tradingkit

[![CI](https://github.com/felixs100701-cpu/tradingkit/actions/workflows/ci.yml/badge.svg)](https://github.com/felixs100701-cpu/tradingkit/actions/workflows/ci.yml)

The math behind a trading journal, as a small TypeScript library with no
runtime dependencies:

- **PnL per instrument** for forex, metals, energy, CFD indices, crypto, single
  stocks and exchange-traded futures, together with the currency each result
  is in
- **Futures contract specs** (tick size, tick value, settlement currency) for
  51 CME, CBOT, NYMEX, COMEX and Eurex contracts, plus contract-month parsing
  (`MNQU6`, `ES 12-25`)
- **FIFO fill pairing** that turns raw executions into round trips, with
  partial fills and pro-rata commission
- **Scaled-entry grouping** that collapses a scale-in, reported by the broker
  as several trades, into one trade idea, so win rates and streaks stay honest
- **Market sessions** as fixed UTC buckets, plus NYSE holidays and the FX
  weekend, aware of US daylight saving time
- **MetaTrader 4/5 reports**: the closed-trades table of an HTML statement as
  plain rows

tradingkit is extracted from the production code of [TMI](https://tmi-ai.com),
an AI trading journal for prop-firm traders, where it prices and groups the
trades users import from their brokers.

## Install

```sh
npm install tradingkit
```

ESM only, TypeScript types included, Node.js 20 or newer. The code uses no
Node.js APIs.

## Usage

### PnL

```ts
import { calcPnl, calcGrossWithCurrency, getSettlementCurrency, isKnownInstrument } from "tradingkit";

calcPnl("XAUUSD", "LONG", 2000, 2001, 1);        // 100: one lot of gold is 100 oz
calcPnl("NQ", "LONG", 20000, 20010, 1);          // 200: the Nasdaq future pays 20 USD per point
calcPnl("NAS100", "LONG", 20000, 20010, 1);      // 10: the CFD pays 1 USD per point and lot
calcPnl("BTCUSD", "SHORT", 51000, 50000, 2, 10); // 1990: fees are subtracted

// A result is in the instrument's settlement currency, not always USD:
calcPnl("DE40", "SHORT", 25500, 25440, 10);      // 600
getSettlementCurrency("DE40");                   // "EUR"

// Non-USD futures come with their currency:
calcGrossWithCurrency("FDAX", "LONG", 18000, 18100, 1); // { gross: 2500, currency: "EUR" }

// Unknown symbols are priced with a multiplier of 1, so check first:
isKnownInstrument("NAS100"); // true
isKnownInstrument("USDSEK"); // false
```

Good to know:

- **No currency conversion.** `calcPnl` returns the amount in
  `getSettlementCurrency(symbol)`. Converting it into the account currency is
  up to you. A gross from `grossDirectionalPnl` is in
  `getInstrumentCurrency(symbol)` instead; the two differ for USD-base pairs
  such as USDJPY, which `calcPnl` already returns in USD.
- **CFD contract sizes** of indices, metals and energy follow FTMO's published
  MT5 symbol specifications for FTMO's own names. The same market under another
  name can be another contract: `UK100.cash` is 1 per point and `UK100` 10,
  `USOIL` is 1,000 barrels a lot and `XTIUSD` 100. Most coins count as 1 coin a
  lot even where FTMO lists more (10 for `ETHUSD`). Brokers differ, so compare
  the sizes with your broker's symbol specification.
- **Unknown symbols** get a multiplier of 1. Call `isKnownInstrument()` before
  you show a value per point to anyone.
- **Cent accounts.** `XAUUSDc` is priced differently from `XAUUSD`. Pass the
  broker's own symbol to the PnL functions, not the output of
  `normalizeSymbol()`.

### Futures

```ts
import { getFuturesSpecs, resolveFuturesContract } from "tradingkit";

getFuturesSpecs("MNQU6");         // { exchange: "CME", tickSize: 0.25, tickValue: 0.5, contractSize: 2 }
resolveFuturesContract("MNQU26"); // { spec: <MNQ spec>, contractMonth: "U26" }
resolveFuturesContract("ESX50");  // null: a CFD name, not the ES contract
```

`getFuturesSpecs` is lenient and reads `ESX50` as `ES`. Use
`resolveFuturesContract` when the input may be a CFD name.

### FIFO fill pairing

```ts
import { pairFillsFifo } from "tradingkit";

const at = (minute: number) => new Date(Date.UTC(2026, 8, 1, 13, 30 + minute));
const { legs, unpaired } = pairFillsFifo([
  { side: "BUY",  qty: 2, price: 20000, time: at(0), commission: 4, row: 1 },
  { side: "SELL", qty: 1, price: 20010, time: at(1), commission: 1, row: 2 },
  { side: "SELL", qty: 1, price: 20020, time: at(2), commission: 1, row: 3 },
]);
// legs: two LONG legs of 1 lot, closed at 20010 and 20020, fees 3 each
// unpaired: []
```

Pass the fills in time order. `row` is your own reference, for example the
line of an export, and comes back with each leg.

### Scaled entries and streaks

```ts
import { groupLayeredTrades, calculateStreak } from "tradingkit";

// Newest first: three fills, five seconds apart.
const trades = [
  { symbol: "NAS100", direction: "LONG", pnl: -30, status: "LOSS", entryDate: new Date("2026-06-06T10:00:10Z") },
  { symbol: "NAS100", direction: "LONG", pnl: -40, status: "LOSS", entryDate: new Date("2026-06-06T10:00:05Z") },
  { symbol: "NAS100", direction: "LONG", pnl: -50, status: "LOSS", entryDate: new Date("2026-06-06T10:00:00Z") },
];

const ideas = groupLayeredTrades(trades); // one idea: fills 3, pnl -120, status "LOSS"
calculateStreak(ideas);                   // -1
calculateStreak(trades);                  // -3 without grouping
```

Fills with the same symbol and direction, each within 15 seconds of the
previous one, form one idea.

### Market sessions and holidays

```ts
import { marketSessionId, marketSessionLabel, nyseHoliday, fxWeekendReopen } from "tradingkit";

marketSessionId(new Date("2026-06-06T08:00:00Z"));    // "london"
marketSessionLabel(new Date("2026-06-06T13:00:00Z")); // "New York"
nyseHoliday(new Date("2026-11-26T15:00:00Z"));        // "Thanksgiving Day"
fxWeekendReopen(new Date("2026-12-05T12:00:00Z"));    // 2026-12-06T22:00:00.000Z, Sunday 17:00 in New York
```

Sessions are fixed UTC buckets, so a change to daylight saving time never
moves a trade into another session:

| Session     | UTC           |
| ----------- | ------------- |
| `asian`     | 00:00 - 07:00 |
| `london`    | 07:00 - 12:00 |
| `new_york`  | 12:00 - 17:00 |
| `late_ny`   | 17:00 - 21:00 |
| `off_hours` | 21:00 - 24:00 |

`nyseHoliday` applies the exchange's standing holiday rules, including observed
days and Good Friday. Unscheduled closures cannot be known in advance.
`fxWeekendReopen` follows the FX week from Sunday 17:00 to Friday 17:00 New
York time.

### MetaTrader 4/5 HTML reports

```ts
import { readFile } from "node:fs/promises";
import { looksLikeHtml, parseHtmlReport } from "tradingkit";

const text = await readFile("statement.htm", "utf8");
if (looksLikeHtml(text)) {
  const { headers, rows } = parseHtmlReport(text);
  // headers: ["Ticket", "Open Time", "Type", "Size", "Item", "Price", ...]
  // rows: one string[] per closed trade
}
```

`parseHtmlReport` finds the closed-trades table of an MT4 statement or the
Positions section of an MT5 report, skips balance, summary and open-trade
rows, and maps German column names to the English ones. If a file is UTF-16
encoded (it starts with the bytes `FF FE`), decode it with
`new TextDecoder("utf-16le")` first.

### Symbols

```ts
import { normalizeSymbol } from "tradingkit";

normalizeSymbol("NAS100");  // "NDX"
normalizeSymbol("US100");   // "NDX"
normalizeSymbol("eur/usd"); // "EURUSD"
normalizeSymbol("XAUUSDc"); // "XAUUSD"
```

Maps a hand-checked alias list (gold, Nasdaq 100, S&P 500, DAX, Bitcoin) to one
name, for grouping and comparing trades across brokers. Other symbols come back
uppercased, without spaces, slashes, dashes or underscores.

## API

Every export has a doc comment in the source.

- **PnL** (`src/pnl.ts`): `calcPnl`, `calcFuturesPnl`, `calcGrossWithCurrency`,
  `grossDirectionalPnl`, `getLotMultiplier`, `isKnownInstrument`,
  `getInstrumentCurrency`, `getSettlementCurrency`, `getInstrumentSpec`,
  `calcStatus`, `normalizeFees`, `netMt5Deal`, `netMt5Deals`, types
  `Direction`, `Mt5Netting`
- **Futures** (`src/futures.ts`): `FUTURES_SYMBOLS`, `getFuturesSpecs`,
  `resolveFuturesContract`, `stripContractMonth`, `extractContractMonth`,
  `STRICT_CONTRACT_SUFFIX`, type `FuturesSpec`
- **Fills** (`src/fills.ts`): `pairFillsFifo`, types `PairableFill`,
  `PairedLeg`
- **Grouping** (`src/grouping.ts`): `groupLayeredTrades`, `calculateStreak`,
  types `LayerableTrade`, `TradeIdea`
- **Sessions** (`src/sessions.ts`): `marketSessionId`,
  `marketSessionIdFromUtcHour`, `marketSessionLabel`, `SESSION_LABELS`,
  `SESSION_UTC_WINDOWS`, `LONDON_OVERLAP_END_UTC_HOUR`, `nyseHoliday`,
  `fxWeekendReopen`, type `MarketSessionId`
- **MetaTrader** (`src/metatrader.ts`): `looksLikeHtml`, `parseHtmlReport`
- **Symbols** (`src/symbols.ts`): `normalizeSymbol`

## Not included

tradingkit does not fetch prices or exchange rates and does not talk to
brokers. Prop-firm rule checks (daily loss limits, drawdown) are not part of
this release.

## Contributing

Bug reports, contract specs and new report languages are welcome. See
[CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE), Copyright (c) 2026 Quantpeak Holdings LLC.

MetaTrader is a trademark of MetaQuotes Ltd. FTMO, CME Group, Eurex and NYSE
are named only to identify specifications; tradingkit is not affiliated with
any of them.
