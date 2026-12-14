/**
 * PnL per instrument type: forex, metals, energy, CFD indices, crypto, single
 * stocks and exchange-traded futures.
 *
 * CFD contract sizes of indices, metals and energy follow FTMO's MT5 symbol
 * specifications (https://ftmo.com/en/symbols/) for FTMO's own names. The same
 * market under another name can be another contract (UK100.cash 1 per point,
 * UK100 10), and most coins count as 1 a lot even where FTMO lists more. Other
 * brokers can differ as well, so compare the sizes with your broker's symbol
 * specification. Exchange-traded futures are priced with the tick table in
 * futures.ts.
 *
 * Everything here is synchronous and never converts between currencies:
 * getSettlementCurrency() and getInstrumentCurrency() tell you which currency
 * a result is in, and converting it to the account currency is up to you.
 */
import { getFuturesSpecs } from "./futures.js";

/** Trade direction. */
export type Direction = "LONG" | "SHORT";

/**
 * Troy ounces in one lot of a spot metal, by its ISO 4217 code. The contract
 * size does not depend on the currency the metal is quoted in.
 */
const METAL_LOT_OZ = new Map([["XAU", 100], ["XAG", 5000], ["XPT", 100], ["XPD", 100]]);
const MAJORS = ["USD", "EUR", "GBP", "JPY", "CHF", "AUD", "NZD", "CAD"];

/**
 * Lot size of a spot metal written as metal plus a major quote currency
 * (XAUJPY, XAGCHF, XPTEUR), or null for anything else. Expects the symbol
 * already normalised to upper-case letters and digits.
 */
function metalCrossLot(s: string): number | null {
  if (s.length !== 6 || !MAJORS.includes(s.slice(3))) return null;
  return METAL_LOT_OZ.get(s.slice(0, 3)) ?? null;
}

/**
 * Every currency in ISO 4217 (list one of 2026-09-17, https://www.six-group.com)
 * without its metal, fund and test codes, plus CNH, the offshore yuan brokers
 * quote, and HRK and BGN, which the euro replaced but older trades still carry.
 */
const CURRENCIES = new Set((
  "AED AFN ALL AMD AOA ARS AUD AWG AZN BAM BBD BDT BHD BIF BMD BND BOB BRL BSD BTN " +
  "BWP BYN BZD CAD CDF CHF CLP CNY COP CRC CUP CVE CZK DJF DKK DOP DZD EGP ERN ETB " +
  "EUR FJD FKP GBP GEL GHS GIP GMD GNF GTQ GYD HKD HNL HTG HUF IDR ILS INR IQD IRR " +
  "ISK JMD JOD JPY KES KGS KHR KMF KPW KRW KWD KYD KZT LAK LBP LKR LRD LSL LYD MAD " +
  "MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MYR MZN NAD NGN NIO NOK NPR NZD OMR " +
  "PAB PEN PGK PHP PKR PLN PYG QAR RON RSD RUB RWF SAR SBD SCR SDG SEK SGD SHP SLE " +
  "SOS SRD SSP STN SVC SYP SZL THB TJS TMT TND TOP TRY TTD TWD TZS UAH UGX USD UYU " +
  "UZS VED VES VND VUV WST XAF XCD XCG XOF XPF YER ZAR ZMW ZWG " +
  "CNH HRK BGN"
).split(" "));

/**
 * Whether a symbol is a currency pair: two currencies, one of them a major.
 * Expects the symbol already normalised to upper-case letters and digits.
 *
 * Any six letters containing a major used to count, so every coin, oil and gas
 * name quoted in dollars got the forex lot until someone listed it.
 */
function isCurrencyPair(s: string): boolean {
  const base = s.slice(0, 3);
  const quote = s.slice(3);
  return CURRENCIES.has(base) && CURRENCIES.has(quote) && (MAJORS.includes(base) || MAJORS.includes(quote));
}

/**
 * Contract size of a symbol: what a move of one price unit is worth per lot,
 * in the instrument's quote currency (see getInstrumentCurrency).
 *
 * Returns null for an unknown symbol, not 1, so "unknown" can be told apart
 * from "one point is worth one unit", which NAS100 legitimately is.
 */
function resolveLotMultiplier(symbol: string): number | null {
  const s = symbol.toUpperCase().replace(/[^A-Z0-9]/g, "");

  // ── Metals ──────────────────────────────────────────────────────────────
  if (s === "XAUUSD" || s === "GOLD" || s === "XAUEUR" || s === "XAUGBP")
    return 100;       // 1 lot = 100 troy oz
  if (s === "XAGUSD" || s === "SILVER" || s === "XAGEUR")
    return 5000;      // 1 lot = 5,000 troy oz
  if (s === "XPTUSD" || s === "PLATINUM")
    return 100;       // 1 lot = 100 troy oz
  if (s === "XPDUSD" || s === "PALLADIUM")
    return 100;
  // Every other metal quoted in a major currency (XAUJPY, XAGCHF, XPTEUR ...)
  // is the same contract priced in another currency. Before this check the old
  // forex rule (see isCurrencyPair) took them for currency pairs and booked
  // 100000 per lot: 1000x too much for gold, platinum and palladium, 20x for
  // silver. getInstrumentCurrency names the quote currency to convert from.
  const metalLot = metalCrossLot(s);
  if (metalLot !== null) return metalLot;
  // Copper is FTMO's XCU/USD, source: https://ftmo.com/en/symbols/. OANDA trades
  // the same name at 25,000 lb, so isKnownInstrument does not vouch for it.
  if (s === "XCUUSD")
    return 100;

  // ── Energy ───────────────────────────────────────────────────────────────
  if (s === "USOIL" || s === "WTI" || s === "CL" || s === "CRUDE")
    return 1000;      // 1 lot = 1,000 barrels
  if (s === "UKOIL" || s === "BRENT" || s === "BRENTOIL")
    return 1000;
  if (s === "NATGAS" || s === "NG")
    return 10000;     // 1 lot = 10,000 MMBtu
  // The spot spellings are a contract of their own: oil is 100 barrels a lot,
  // not the 1,000 above. Source: IC Markets commodity sheet (XTI and XBR 100,
  // XNG 10,000), same for oil at TMGM; EC Markets is the exception with 1,000.
  // Unlisted, the old forex rule booked them at 100000 per lot.
  if (s === "XTIUSD" || s === "XBRUSD")
    return 100;       // 1 lot = 100 barrels
  if (s === "XNGUSD")
    return 10000;     // 1 lot = 10,000 MMBtu
  // USOUSD and UKOUSD fell under the same rule. 100 barrels on the symbol
  // pages of FundedNext and Eightcap (Bybit and Bitget list 1,000).
  if (s === "USOUSD" || s === "UKOUSD")
    return 100;
  // So did WTIUSD and BCOUSD, but those are the 1,000-barrel contract: WTIUSD at
  // XBTFX and GoFX, BCOUSD at OANDA on MT5 and TradingView (100 on OANDA's MT4).
  // BRNUSD (XBTFX, GoFX) and WTICOUSD (OANDA) are their counterparts on the same
  // pages, at the same sizes.
  if (s === "WTIUSD" || s === "BCOUSD" || s === "BRNUSD" || s === "WTICOUSD")
    return 1000;
  // Natural gas on those pages: NGCUSD at XBTFX and GoFX, NATGASUSD at OANDA on
  // MT5 and TradingView (2,500 on OANDA's MT4).
  if (s === "NGCUSD" || s === "NATGASUSD")
    return 10000;     // 1 lot = 10,000 MMBtu
  // FTMO's cash CFDs, source: https://ftmo.com/en/symbols/. The suffix stays on
  // here, unlike in getInstrumentCurrency: the contract is a tenth of the plain
  // USOIL, UKOIL and NATGAS above. Unlisted, they counted as 1 per point.
  if (s === "USOILCASH" || s === "UKOILCASH")
    return 100;       // 1 lot = 100 barrels
  if (s === "NATGASCASH")
    return 1000;      // 1 lot = 1,000 MMBtu
  if (s === "HEATOILC")
    return 100;       // HEATOIL.c, contract size 100

  // ── Indices (CFD - FTMO MT5 contract sizes) ──────────────────────────────
  // Formula: PnL = price_diff × lots × contract_size
  // Source: FTMO MT5 symbol specifications (verified from MT5 app)
  // FTMO's cash CFDs carry a size of their own, source:
  // https://ftmo.com/en/symbols/. They used to share the lists of the plain
  // names below, which booked them 10x too large; DXY.cash was not listed.
  if (["UK100CASH", "FRA40CASH", "EU50CASH", "AUS200CASH", "HK50CASH"].includes(s))
    return 1;
  if (s === "JP225CASH")
    return 10;
  if (s === "DXYCASH")
    return 100;
  // US Indices - FTMO uses contract size 1 for all US indices
  if (["NAS100", "US100", "NASDAQ", "NDX", "NQ", "NAS100CASH", "US100CASH"].includes(s))
    return 1;         // FTMO MT5: contract size 1 → 1 lot, 1pt = $1
  if (["US500", "SPX500", "SP500", "SPX", "ES", "US500CASH"].includes(s))
    return 1;         // FTMO MT5: contract size 1 → 1 lot, 1pt = $1
  if (["US30", "DJ30", "DOW", "YM", "US30CASH"].includes(s))
    return 1;         // FTMO MT5: contract size 1 → 1 lot, 1pt = $1
  if (["US2000", "RTY", "US2000CASH"].includes(s))
    return 1;         // FTMO MT5: contract size 1
  if (s === "VIX")
    return 100;
  // European Indices
  if (["GER40", "DAX", "DAX40", "DE40", "GER30", "GER40CASH"].includes(s))
    return 1;         // contract size 1, quoted in EUR
  if (["UK100", "FTSE", "FTSE100"].includes(s))
    return 10;        // contract size 10 (GBP)
  if (["FRA40", "CAC40", "CAC"].includes(s))
    return 10;        // contract size 10 (EUR)
  if (["EU50", "EURO50", "EUSTX50"].includes(s))
    return 10;
  if (["SPA35", "IBEX35"].includes(s))
    return 10;
  if (["ITA40", "FTMIB"].includes(s))
    return 10;
  if (["SUI20", "SMI"].includes(s))
    return 10;
  // Asian / Other Indices
  if (["JPN225", "NIKKEI", "NI225"].includes(s))
    return 100;       // contract size 100 (JPY) - use 100 as approx
  if (["AUS200", "ASX200"].includes(s))
    return 10;
  if (["HK50", "HSI"].includes(s))
    return 10;
  if (["CHN50", "CN50"].includes(s))
    return 10;

  // ── Crypto (1 lot = 1 coin) ──────────────────────────────────────────────
  if (s.startsWith("BTC") || s === "BITCOIN")  return 1;
  if (s.startsWith("ETH") || s === "ETHEREUM") return 1;
  if (s.startsWith("XRP"))  return 1;
  if (s.startsWith("SOL"))  return 1;
  if (s.startsWith("BNB"))  return 1;
  if (s.startsWith("ADA"))  return 1;
  if (s.startsWith("DOT"))  return 1;
  if (s.startsWith("LTC"))  return 1;
  if (s.startsWith("AVAX")) return 1;
  if (s.startsWith("LINK")) return 1;
  // FTMO's 100,000-coin lots, source: https://ftmo.com/en/symbols/. The old forex
  // rule hit that number by chance. Other firms size the same names differently
  // (XLMUSD is 100 at FundedNext), so isKnownInstrument does not vouch for them.
  if (["ALGUSD", "BARUSD", "IMXUSD", "MANUSD", "SANUSD", "XLMUSD", "XTZUSD"].includes(s))
    return 100000;

  // ── Individual Stocks (1 lot = 1 share) ─────────────────────────────────
  if (["AAPL", "TSLA", "NVDA", "AMZN", "GOOGL", "GOOG", "META", "MSFT",
       "NFLX", "AMD", "INTC", "BABA", "UBER", "SPOT", "PYPL"].includes(s))
    return 1;

  // ── Forex (standard lot = 100,000 units) ────────────────────────────────
  if (isCurrencyPair(s)) return 100000;

  // Unknown symbol or empty: null, not 1 (see the comment above).
  return null;
}

/**
 * Contract size per lot (see resolveLotMultiplier), with unknown symbols
 * defaulting to 1. Use isKnownInstrument() when you need to know whether the
 * 1 is real.
 */
export function getLotMultiplier(symbol: string): number {
  return resolveLotMultiplier(symbol) ?? 1;
}

/**
 * Whether the symbol can actually be priced, as opposed to falling back to the
 * default multiplier of 1. Check it before you show a contract value to a user
 * or hand it to an AI model: an invented "1.00 per point" reads like a fact
 * and is worse than admitting the symbol is unknown.
 */
export function isKnownInstrument(symbol: string): boolean {
  if (getFuturesSpecs(symbol)) return true;
  const raw = resolveLotMultiplier(symbol);
  if (raw === null) return false;
  const s = symbol.toUpperCase().replace(/[^A-Z0-9]/g, "");
  // 100000 comes from the forex arm or from FTMO's coins, and of those only a
  // pair of two majors is stated as a fact. Exotics (USDSEK) are priced but not
  // vouched for, and the coins, like XCUUSD, carry FTMO's lot only. Every other
  // explicit branch is unaffected.
  if (s === "XCUUSD") return false;
  if (raw !== 100000) return true;
  return s.length === 6 && MAJORS.includes(s.slice(0, 3)) && MAJORS.includes(s.slice(3));
}

/**
 * Currency an instrument's contract size is quoted in, i.e. the currency a raw
 * `points x lots x contractSize` gross comes out in (grossDirectionalPnl).
 *
 * getLotMultiplier() returns a bare per-point number without a currency: DE40
 * is "1" because one DAX point per lot is worth one EURO, UK100 is "10"
 * because one FTSE point is worth TEN POUNDS. Booking that number in a USD
 * account without converting it is off by the exchange rate.
 *
 * If your gross comes from grossDirectionalPnl, use this function. If it comes
 * from calcPnl(), use getSettlementCurrency() instead, which differs for
 * USD-base forex pairs.
 *
 * The groups below follow the same order as resolveLotMultiplier, so the two
 * tables stay easy to compare. Names it prices by its default of 1 (SPN35, N25,
 * the stocks) appear only here.
 */
export function getInstrumentCurrency(symbol: string): string {
  // Exchange-traded futures carry their settlement currency in their spec
  // table, and it is authoritative (FDAX is EUR 25 per point, not USD 25).
  const futures = getFuturesSpecs(symbol);
  if (futures) return futures.settlementCurrency ?? "USD";

  // Brokers suffix the cash CFD of an index (GER40.CASH, UK100CASH). Strip it
  // once here instead of listing every variant twice: no USD-quoted symbol
  // collides with a non-USD one after the suffix is gone.
  //
  // Deliberately NOT stripping a broker account-type suffix such as the "c"
  // of a cent-account symbol (XAUUSDc). On a cent account money is reported
  // 100x; for gold that 100x cancels against the 100 oz contract size, so
  // XAUUSDC is priced with a multiplier of 1. Normalizing the suffix away
  // would make cent-account amounts 100x too large.
  const s = symbol.toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/CASH$/, "");

  // ── Metals: the quote currency is in the symbol ──────────────────────────
  if (s === "XAUEUR" || s === "XAGEUR") return "EUR";
  if (s === "XAUGBP") return "GBP";
  if (["XAUUSD", "GOLD", "XAGUSD", "SILVER", "XPTUSD", "PLATINUM", "XPDUSD", "PALLADIUM"].includes(s))
    return "USD";
  // The other metal crosses getLotMultiplier prices (XAUJPY, XAGCHF ...) are
  // quoted in their last three letters. The pair rule below says the same, but
  // it is written for forex and must not be what keeps them off USD.
  if (metalCrossLot(s) !== null) return s.slice(3);

  // ── Energy: WTI, Brent and Henry Hub all settle in USD ───────────────────
  if (["USOIL", "WTI", "CL", "CRUDE", "UKOIL", "BRENT", "BRENTOIL", "NATGAS", "NG",
       "XTIUSD", "XBRUSD", "XNGUSD", "USOUSD", "UKOUSD", "WTIUSD", "BCOUSD",
       "BRNUSD", "WTICOUSD", "NGCUSD", "NATGASUSD", "HEATOILC"].includes(s))
    return "USD";

  // ── Indices: the currency the contract size is quoted in ─────────────────
  if (["GER40", "DAX", "DAX40", "DE40", "GER30"].includes(s)) return "EUR";
  if (["UK100", "FTSE", "FTSE100"].includes(s)) return "GBP";
  if (["FRA40", "CAC40", "CAC"].includes(s)) return "EUR";
  if (["EU50", "EURO50", "EUSTX50"].includes(s)) return "EUR";
  if (["SPA35", "IBEX35"].includes(s)) return "EUR";
  // FTMO's Spain 35 and Netherlands 25, 1 per point.
  if (["SPN35", "N25"].includes(s)) return "EUR";
  if (["ITA40", "FTMIB"].includes(s)) return "EUR";
  if (["SUI20", "SMI"].includes(s)) return "CHF";
  if (["JPN225", "NIKKEI", "NI225", "JP225"].includes(s)) return "JPY";
  if (["AUS200", "ASX200"].includes(s)) return "AUD";
  if (["HK50", "HSI"].includes(s)) return "HKD";
  // US indices, VIX and the USD-quoted China A50 CFD need no conversion.

  // ── FTMO's European stock CFDs, source: https://ftmo.com/en/symbols/ ─────
  // One share per lot, so the default of 1 already prices them. SAN and TTE are
  // the euro listings FTMO offers, not the US ADRs of the same ticker.
  if (["ADSGN", "AIRF", "ALVG", "BAYGN", "DBKGN", "IBE", "LVMH", "SAN", "SIEGN",
       "VOWGP", "TTE", "BMW", "MBG"].includes(s))
    return "EUR";

  // ── Anything quoted as a 6-character PAIR ────────────────────────────────
  // Forex (EURGBP -> GBP, EURNOK -> NOK) and crypto in a non-USD quote (BTCEUR
  // -> EUR): both are "base+quote", and grossDirectionalPnl books them in the
  // QUOTE currency. Gated on the quote actually being a currency so XAUUSD-style
  // symbols that already fell through above cannot reach here with a bogus
  // 3-letter tail. Only the majors used to count as one, so an exotic pair was
  // reported as USD: one lot of EURNOK over 0.01 is 1,000 NOK, not 1,000 USD.
  if (isCurrencyPair(s) || (s.length === 6 && MAJORS.includes(s.slice(3)))) return s.slice(3);

  // Other single stocks, unknown symbols: USD (conversion is a no-op).
  return "USD";
}

/**
 * Currency the value returned by calcPnl() is denominated in.
 *
 * Identical to getInstrumentCurrency EXCEPT for USD-base forex pairs: calcPnl
 * divides those by the exit price, so USDJPY/USDCHF/USDCAD already come back
 * in USD even though the pair is quoted in JPY/CHF/CAD. Converting them again
 * would be wrong.
 *
 * Do not pair this with a gross that did NOT go through calcPnl: a gross built
 * with grossDirectionalPnl has no such division, so it needs
 * getInstrumentCurrency, or a USDJPY round trip is booked ~150x too large.
 */
export function getSettlementCurrency(symbol: string): string {
  const s = symbol.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (s.length === 6 && s.startsWith("USD") && getLotMultiplier(s) === 100000) return "USD";
  // "FDAX 12-26" is a Eurex contract only as written, "FDAX1226" is unknown.
  return getInstrumentCurrency(getFuturesSpecs(symbol) ? symbol : s);
}

/**
 * PnL in the instrument's SETTLEMENT currency (see getSettlementCurrency), net
 * of `fees`. For a USD-settling instrument on a USD account that is already
 * the account currency; for any other (EUR, JPY, NOK ...) convert it before
 * booking, or e.g. EUR 584.95 is booked as USD 584.95.
 *
 * Exchange-traded futures roots (NQ, ES, MNQ, CL, ...) are priced with their
 * tick value. Non-USD futures (Eurex FDAX, FESX, ...) are NOT: they fall
 * through to the CFD path because this function has no FX context. Use
 * calcGrossWithCurrency() for those.
 */
export function calcPnl(
  symbol: string,
  direction: Direction,
  entryPrice: number,
  exitPrice: number,
  size: number,      // lots
  fees = 0
): number {
  // An exchange-traded futures root (NQ/ES/MNQ/CL/...) uses its tick value,
  // not the CFD "1 point = 1 unit" assumption. getFuturesSpecs returns null for
  // CFD index names (NAS100/US100/GER40), so those still use getLotMultiplier
  // below (NQ is 20 USD per point, NAS100 1 USD per point).
  //
  // Only USD-settling contracts are delegated: this function has no FX
  // context, so it must not return an EUR/CHF amount (Eurex FDAX/FESX/FGBL/
  // FDXM/FSMI) that a caller would book as USD. Use calcGrossWithCurrency for
  // those; here, non-USD specs fall through to the CFD path.
  const futuresSpec = getFuturesSpecs(symbol);
  if (futuresSpec && (futuresSpec.settlementCurrency ?? "USD") === "USD") {
    return calcFuturesPnl(
      direction, entryPrice, exitPrice, size,
      futuresSpec.tickSize, futuresSpec.tickValue, fees,
    );
  }

  const multiplier = getLotMultiplier(symbol);
  const priceDiff = direction === "LONG"
    ? exitPrice - entryPrice
    : entryPrice - exitPrice;

  // For USD/XXX pairs (e.g. USDJPY), profit is in JPY → convert back to USD
  // Simplified: use exit price as rate for USD/XXX pairs
  const s = symbol.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const isUsdBase = s.startsWith("USD") && s.length === 6 && multiplier === 100000;

  let raw: number;
  if (isUsdBase) {
    // USD/JPY etc: pip value = (lot_size / exit_price)
    raw = (priceDiff / exitPrice) * size * multiplier;
  } else {
    raw = priceDiff * size * multiplier;
  }

  return raw - fees;
}

/**
 * Calculate PnL for Futures trades.
 * Formula:
 *   Long:  ((exitPrice - entryPrice) / tickSize) * tickValue * contracts
 *   Short: ((entryPrice - exitPrice) / tickSize) * tickValue * contracts
 */
export function calcFuturesPnl(
  direction: Direction,
  entryPrice: number,
  exitPrice: number,
  contracts: number,
  tickSize: number,
  tickValue: number,
  fees = 0
): number {
  const priceDiff =
    direction === "LONG"
      ? exitPrice - entryPrice
      : entryPrice - exitPrice;

  const ticks = priceDiff / tickSize;
  const raw = ticks * tickValue * contracts;
  return raw - fees;
}

/** WIN for a positive PnL, LOSS for a negative one, BREAKEVEN for exactly 0. */
export function calcStatus(pnl: number): "WIN" | "LOSS" | "BREAKEVEN" {
  if (pnl > 0) return "WIN";
  if (pnl < 0) return "LOSS";
  return "BREAKEVEN";
}

/**
 * Normalize a user- or broker-supplied fee to a finite, non-negative
 * magnitude. Guards against two failure modes:
 *   - A sign-flipped fee (e.g. -50) must NOT inflate PnL. The calc functions
 *     do `raw - fees`, so a negative fee would ADD to profit; abs() prevents
 *     that.
 *   - A non-numeric/NaN/Infinity value must not turn PnL or fees into NaN.
 * With fees normalized, fees are always >= 0 and `pnl = gross - fees` holds.
 */
export function normalizeFees(value: unknown): number {
  const n = Math.abs(Number(value));
  return Number.isFinite(n) ? n : 0;
}

/**
 * Per-instrument sizing spec for risk / position-size calculators.
 *
 * `lotValue` is the canonical PnL multiplier (getLotMultiplier), so the
 * position size a user is shown matches how PnL is actually booked. For
 * exchange-traded futures roots (NQ/ES/CL/...) the per-point value is the
 * futures contractSize (= tickValue/tickSize), the same number calcPnl uses
 * via getFuturesSpecs.
 *
 * `pipSize` is display-only: it sets the "SL pips" granularity. It cancels out
 * of the lot-size math (lotSize = risk / (|priceDiff| * lotValue)), so it never
 * affects sizing, only the pips count shown next to it.
 */
export function getInstrumentSpec(symbol: string): { lotValue: number; pipSize: number } {
  const s = symbol.toUpperCase().replace(/[^A-Z0-9]/g, "");

  // Exchange-traded futures roots keep their tick-based per-point value.
  const futuresSpec = getFuturesSpecs(symbol);
  const lotValue = futuresSpec ? futuresSpec.tickValue / futuresSpec.tickSize : getLotMultiplier(symbol);

  // Display granularity for the SL-pips readout (does not affect lot sizing).
  // Metals have a pip of their own. Platinum and palladium trade like gold (USD
  // per ounce, 100 oz lot), so they share its 0.01 pip.
  let pipSize = 1;
  if (s.startsWith("XAU") || s === "GOLD") pipSize = 0.01;
  else if (s.startsWith("XAG") || s === "SILVER") pipSize = 0.001;
  else if (s.startsWith("XPT") || s === "PLATINUM" || s.startsWith("XPD") || s === "PALLADIUM") pipSize = 0.01;
  else if (isCurrencyPair(s)) pipSize = s.includes("JPY") ? 0.01 : 0.0001;

  return { lotValue, pipSize };
}

// ── Broker netting helpers ──────────────────────────────────────────────────

export type Mt5Netting = { pnl: number; fees: number };

/** typeof NaN / Infinity is "number", so a plain typeof check is not enough. */
const finite = (v: unknown): number =>
  typeof v === "number" && Number.isFinite(v) ? v : 0;

/**
 * Net one MetaTrader 5 deal.
 *
 * MT5 reports commission and swap as SIGNED per-deal numbers (negative =
 * charged, positive = credited). `pnl` is the signed sum profit + swap +
 * commission; `fees` holds COSTS only: the commission magnitude plus the
 * charged (negative) part of the swap. A positive (carry) swap is income, NOT
 * a fee.
 *
 * Returns raw money: on a cent account, scale the result yourself. Only use
 * this for signed MT5 deal values; a CSV export whose commission sign is
 * unknown needs its own convention.
 */
export function netMt5Deal(profit: unknown, swap: unknown, commission: unknown): Mt5Netting {
  const p = finite(profit);
  const s = finite(swap);
  const c = finite(commission);
  return { pnl: p + s + c, fees: Math.abs(c) + Math.max(0, -s) };
}

/** Sum netMt5Deal over the deals of one position. */
export function netMt5Deals(
  deals: ReadonlyArray<{ profit?: unknown; swap?: unknown; commission?: unknown }>
): Mt5Netting {
  let pnl = 0;
  let fees = 0;
  for (const d of deals) {
    const n = netMt5Deal(d.profit, d.swap, d.commission);
    pnl += n.pnl;
    fees += n.fees;
  }
  return { pnl, fees };
}

/**
 * Directional gross for a CFD-style fill: (exit - entry) for LONG, inverted for
 * SHORT, times quantity times contract size. The result is in the
 * instrument's quote currency (getInstrumentCurrency).
 */
export function grossDirectionalPnl(
  direction: Direction,
  entryPrice: number,
  exitPrice: number,
  qty: number,
  contractSize: number
): number {
  const priceDiff = direction === "LONG" ? exitPrice - entryPrice : entryPrice - exitPrice;
  return priceDiff * qty * contractSize;
}

/**
 * Gross PnL in the INSTRUMENT's own currency, together with that currency.
 *
 * Use this when you convert into an account currency: amount and currency are
 * resolved together, so they cannot disagree. Unlike calcPnl it prices non-USD
 * futures too (FDAX: a 100-point move on 1 contract is EUR 2500, where calcPnl
 * returns 100).
 *
 * Fees are NOT applied here: they are usually charged in the account currency,
 * so net them AFTER converting the gross.
 */
export function calcGrossWithCurrency(
  symbol: string,
  direction: Direction,
  entryPrice: number,
  exitPrice: number,
  size: number,
): { gross: number; currency: string } {
  const spec = getFuturesSpecs(symbol);
  if (spec) {
    // Covers USD contracts too, where this is exactly what calcPnl already does.
    return {
      gross: calcFuturesPnl(direction, entryPrice, exitPrice, size, spec.tickSize, spec.tickValue, 0),
      currency: spec.settlementCurrency ?? "USD",
    };
  }
  return {
    gross: calcPnl(symbol, direction, entryPrice, exitPrice, size, 0),
    currency: getSettlementCurrency(symbol),
  };
}
