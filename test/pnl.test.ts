import { describe, it, expect } from "vitest";
import {
  calcPnl,
  calcFuturesPnl,
  calcStatus,
  calcGrossWithCurrency,
  getInstrumentCurrency,
  getInstrumentSpec,
  getLotMultiplier,
  getSettlementCurrency,
  grossDirectionalPnl,
  isKnownInstrument,
  netMt5Deal,
  netMt5Deals,
  normalizeFees,
} from "../src/pnl.js";

describe("calcPnl - LONG trades", () => {
  it("calculates profit on a LONG BTC trade", () => {
    // BTC: multiplier=1, LONG: (exitPrice - entryPrice) * size * 1
    expect(calcPnl("BTCUSD", "LONG", 50000, 51000, 1)).toBe(1000);
  });

  it("calculates loss on a LONG BTC trade", () => {
    expect(calcPnl("BTCUSD", "LONG", 51000, 50000, 1)).toBe(-1000);
  });

  it("scales with position size", () => {
    expect(calcPnl("BTCUSD", "LONG", 50000, 51000, 2)).toBe(2000);
  });
});

describe("calcPnl - SHORT trades", () => {
  it("calculates profit on a SHORT BTC trade", () => {
    // SHORT: (entryPrice - exitPrice) * size * multiplier
    expect(calcPnl("BTCUSD", "SHORT", 51000, 50000, 1)).toBe(1000);
  });

  it("calculates loss on a SHORT BTC trade", () => {
    expect(calcPnl("BTCUSD", "SHORT", 50000, 51000, 1)).toBe(-1000);
  });
});

describe("calcPnl - fees", () => {
  it("deducts fees from gross P&L", () => {
    expect(calcPnl("BTCUSD", "LONG", 50000, 51000, 1, 10)).toBe(990);
  });

  it("defaults fees to 0", () => {
    expect(calcPnl("BTCUSD", "LONG", 50000, 51000, 1)).toBe(1000);
  });
});

describe("calcPnl - instrument multipliers", () => {
  it("applies 100x multiplier for XAUUSD (gold)", () => {
    // 1 lot gold, 1 point move = 100 USD
    expect(calcPnl("XAUUSD", "LONG", 2000, 2001, 1)).toBe(100);
  });

  it("applies 1x multiplier for NAS100 (index)", () => {
    expect(calcPnl("NAS100", "LONG", 18000, 18010, 1)).toBe(10);
  });

  it("applies 1000x multiplier for USOIL (energy)", () => {
    expect(calcPnl("USOIL", "LONG", 80, 81, 1)).toBe(1000);
  });
});

describe("calcPnl - metal crosses use the metal lot, not the forex lot", () => {
  // Only XAUUSD/XAUEUR/XAUGBP, XAGUSD/XAGEUR, XPTUSD and XPDUSD were listed.
  // Every other metal cross fell through to the six-letter forex fallback and
  // booked 100000 per lot: 1000x too much for gold, platinum and palladium,
  // 20x for silver (calcPnl("XAUCHF", "LONG", 2000, 2001, 1) was 100000).
  const MAJORS = ["USD", "EUR", "GBP", "JPY", "CHF", "AUD", "NZD", "CAD"];

  it("books gold, platinum and palladium at 100 oz per lot in every major quote", () => {
    for (const metal of ["XAU", "XPT", "XPD"]) {
      for (const quote of MAJORS) {
        expect(calcPnl(metal + quote, "LONG", 2000, 2001, 1)).toBe(100);
      }
    }
  });

  it("books silver at 5000 oz per lot in every major quote", () => {
    for (const quote of MAJORS) {
      expect(calcPnl("XAG" + quote, "SHORT", 31, 30, 1)).toBe(5000);
    }
  });

  it("normalises broker spellings like every other symbol", () => {
    expect(calcPnl("xau/chf", "LONG", 2000, 2001, 1)).toBe(100);
    expect(calcPnl("XAG-JPY", "LONG", 4500, 4501, 1)).toBe(5000);
  });

  it("keeps the gross in the quote currency, for the caller to convert", () => {
    expect(calcGrossWithCurrency("XAUCHF", "LONG", 2000, 2001, 1)).toEqual({ gross: 100, currency: "CHF" });
    expect(calcGrossWithCurrency("XAGJPY", "LONG", 4500, 4501, 1)).toEqual({ gross: 5000, currency: "JPY" });
    expect(getSettlementCurrency("XPTAUD")).toBe("AUD");
    expect(getInstrumentCurrency("XPDCAD")).toBe("CAD");
  });
});

describe("calcPnl - spot energy pairs use the energy lot, not the forex lot", () => {
  // XTIUSD, XBRUSD and XNGUSD were not listed, so the six-letter forex fallback
  // booked them at 100000 per lot: 1000x too much for oil, 10x for natural gas.
  it("books oil at 100 barrels and natural gas at 10000 MMBtu per lot", () => {
    expect(calcPnl("XTIUSD", "LONG", 80, 81, 1)).toBe(100);
    expect(calcPnl("XBRUSD", "SHORT", 84, 83, 0.5)).toBe(50);
    expect(calcPnl("XNGUSD", "LONG", 3, 4, 1)).toBe(10000);
    expect(calcPnl("xti/usd", "LONG", 80, 81, 1)).toBe(100);
  });

  it("keeps the gross in USD", () => {
    expect(calcGrossWithCurrency("XTIUSD", "LONG", 80, 81, 1)).toEqual({ gross: 100, currency: "USD" });
    expect(calcGrossWithCurrency("XBRUSD", "LONG", 84, 85, 1)).toEqual({ gross: 100, currency: "USD" });
    expect(calcGrossWithCurrency("XNGUSD", "LONG", 3, 4, 1)).toEqual({ gross: 10000, currency: "USD" });
  });
});

describe("calcPnl - broker energy spellings use their own lot, not a fallback", () => {
  // USOUSD, UKOUSD, WTIUSD and BCOUSD fell into the same forex fallback (100000
  // per lot). FTMO's USOIL.cash, UKOIL.cash and NATGAS.cash matched nothing and
  // counted as 1 per point.
  it("books USOUSD and UKOUSD at 100 barrels, WTIUSD and BCOUSD at 1000", () => {
    expect(calcPnl("USOUSD", "LONG", 80, 81, 1)).toBe(100);
    expect(calcPnl("UKOUSD", "SHORT", 84, 83, 0.5)).toBe(50);
    expect(calcPnl("WTIUSD", "LONG", 80, 81, 1)).toBe(1000);
    expect(calcPnl("BCOUSD", "SHORT", 84, 83, 0.5)).toBe(500);
  });

  it("books the FTMO cash CFDs at their own size, a tenth of the plain spellings", () => {
    expect(calcPnl("USOIL.cash", "LONG", 80, 81, 1)).toBe(100);
    expect(calcPnl("UKOIL.cash", "SHORT", 84, 83, 0.5)).toBe(50);
    expect(calcPnl("NATGAS.cash", "LONG", 3, 4, 1)).toBe(1000);
    expect(calcPnl("UKOIL", "LONG", 84, 85, 1)).toBe(1000);
    expect(calcPnl("NATGAS", "LONG", 3, 4, 1)).toBe(10000);
  });

  it("books BRNUSD and WTICOUSD at 1000 barrels, gas at 10000 MMBtu, HEATOIL.c at 100", () => {
    expect(calcPnl("BRNUSD", "LONG", 84, 85, 1)).toBe(1000);
    expect(calcPnl("WTICOUSD", "SHORT", 80, 79, 0.5)).toBe(500);
    expect(calcPnl("NGCUSD", "LONG", 3, 4, 1)).toBe(10000);
    expect(calcPnl("NATGASUSD", "SHORT", 4, 3, 0.5)).toBe(5000);
    expect(calcPnl("HEATOIL.c", "LONG", 80, 81, 1)).toBe(100);
  });

  it("keeps the gross in USD", () => {
    for (const [symbol, lot] of [
      ["USOUSD", 100], ["UKOUSD", 100], ["WTIUSD", 1000], ["BCOUSD", 1000],
      ["USOIL.cash", 100], ["UKOIL.cash", 100], ["NATGAS.cash", 1000],
      ["BRNUSD", 1000], ["WTICOUSD", 1000], ["NGCUSD", 10000], ["NATGASUSD", 10000], ["HEATOIL.c", 100],
    ] as const) {
      expect(calcGrossWithCurrency(symbol, "LONG", 80, 81, 1)).toEqual({ gross: lot, currency: "USD" });
    }
  });
});

describe("calcPnl - only two real currencies make a forex pair", () => {
  // Six letters with a major somewhere in them used to be enough. That is how
  // the metal and energy names above got the forex lot, and every coin with them.
  it("takes 100000 per lot for majors and exotics, not for a coin or an index", () => {
    for (const s of ["EURUSD", "eur/jpy", "USDSEK", "EURTRY", "USDCNH", "SGDJPY", "GBPILS", "USDTHB", "EURHRK"]) {
      expect(getLotMultiplier(s)).toBe(100000);
    }
    for (const s of ["BCHUSD", "LNKUSD", "TRXEUR", "USDIDX"]) {
      expect(getLotMultiplier(s)).toBe(1);
    }
    expect(calcPnl("BCHUSD", "LONG", 400, 410, 1)).toBe(10);
  });

  it("keeps the FTMO coins whose lot really is 100,000", () => {
    for (const s of ["ALGUSD", "BARUSD", "IMXUSD", "MANUSD", "SANUSD", "XLMUSD", "XTZUSD"]) {
      expect(calcGrossWithCurrency(s, "LONG", 1, 2, 1)).toEqual({ gross: 100000, currency: "USD" });
    }
  });
});

describe("calcPnl - FTMO cash indices and copper use the size FTMO publishes", () => {
  // UK100.cash and the others shared the list of the plain name and booked 10x
  // too much. DXY.cash and XCU/USD matched nothing and counted as 1 per point.
  it("books one per point, ten for Japan, 100 for the dollar index and copper", () => {
    for (const [symbol, lot, currency] of [
      ["UK100.cash", 1, "GBP"], ["FRA40.cash", 1, "EUR"], ["EU50.cash", 1, "EUR"],
      ["AUS200.cash", 1, "AUD"], ["HK50.cash", 1, "HKD"], ["JP225.cash", 10, "JPY"],
      ["DXY.cash", 100, "USD"], ["XCU/USD", 100, "USD"],
    ] as const) {
      expect(calcGrossWithCurrency(symbol, "LONG", 100, 101, 1)).toEqual({ gross: lot, currency });
    }
  });

  it("leaves the plain index names where they were", () => {
    for (const s of ["UK100", "FRA40", "EU50", "AUS200", "HK50"]) {
      expect(getLotMultiplier(s)).toBe(10);
    }
    expect(getLotMultiplier("JPN225")).toBe(100);
  });
});

describe("calcFuturesPnl", () => {
  it("calculates LONG futures profit correctly", () => {
    // ES: tickSize=0.25, tickValue=12.50 USD, so 4 ticks * 12.50 = 50 USD
    expect(calcFuturesPnl("LONG", 4000, 4001, 1, 0.25, 12.5)).toBe(50);
  });

  it("calculates SHORT futures profit correctly", () => {
    expect(calcFuturesPnl("SHORT", 4001, 4000, 1, 0.25, 12.5)).toBe(50);
  });

  it("calculates LONG futures loss correctly", () => {
    expect(calcFuturesPnl("LONG", 4001, 4000, 1, 0.25, 12.5)).toBe(-50);
  });

  it("scales with contract count", () => {
    expect(calcFuturesPnl("LONG", 4000, 4001, 3, 0.25, 12.5)).toBe(150);
  });

  it("deducts fees from futures P&L", () => {
    expect(calcFuturesPnl("LONG", 4000, 4001, 1, 0.25, 12.5, 5)).toBe(45);
  });
});

describe("calcFuturesPnl - converting the gross, then netting fees, is a no-op at rate 1", () => {
  // A caller that converts a futures gross into the account currency and THEN
  // subtracts fees (gross * rate - fees) must get exactly calcFuturesPnl with
  // fees when the rate is 1, i.e. a USD contract on a USD account.
  const cases = [
    { dir: "LONG" as const, entry: 18000, exit: 18010, contracts: 2, tickSize: 0.25, tickValue: 5, fees: 4.5 },
    { dir: "SHORT" as const, entry: 5000, exit: 4990.5, contracts: 1, tickSize: 0.25, tickValue: 12.5, fees: 2.04 },
    { dir: "LONG" as const, entry: 100, exit: 100, contracts: 3, tickSize: 0.01, tickValue: 1, fees: 0 }, // scratch
  ];

  for (const c of cases) {
    it(`rate=1 path equals calc-with-fees (${c.dir} ${c.entry}->${c.exit})`, () => {
      const grossThenNet = calcFuturesPnl(c.dir, c.entry, c.exit, c.contracts, c.tickSize, c.tickValue, 0) * 1 - c.fees;
      const calcWithFees = calcFuturesPnl(c.dir, c.entry, c.exit, c.contracts, c.tickSize, c.tickValue, c.fees);
      expect(grossThenNet).toBe(calcWithFees);
    });
  }
});

describe("calcPnl - futures roots delegate to tick value (not 1pt=$1)", () => {
  it("prices NQ at $20/pt, not $1/pt", () => {
    // 10pt move, 1 contract: (10/0.25)*5 = $200, NOT priceDiff*1 = $10
    expect(calcPnl("NQ", "LONG", 20000, 20010, 1)).toBe(200);
  });

  it("prices ES at $50/pt", () => {
    expect(calcPnl("ES", "LONG", 20000, 20010, 1)).toBe(500);
  });

  it("prices MNQ at $2/pt", () => {
    // 100pt move: (100/0.25)*0.50 = $200
    expect(calcPnl("MNQ", "LONG", 20000, 20100, 1)).toBe(200);
  });

  it("resolves the contract-month suffix (MNQU6 -> MNQ)", () => {
    expect(calcPnl("MNQU6", "LONG", 20000, 20100, 1)).toBe(200);
  });

  it("subtracts fees on the delegated futures path", () => {
    expect(calcPnl("NQ", "LONG", 20000, 20010, 1, 4)).toBe(196);
  });

  it("leaves CFD index aliases on the 1pt=$1 path (NAS100 != NQ)", () => {
    expect(calcPnl("NAS100", "LONG", 18000, 18010, 1)).toBe(10);
  });
});

describe("calcPnl - non-USD futures are not returned as USD (no FX context)", () => {
  it("does not delegate FDAX to the EUR tick-value path", () => {
    // calcPnl has no FX context, so an EUR tickValue (25/pt) must not be
    // returned verbatim (250) and booked as USD. FDAX falls through to the CFD
    // multiplier path instead (raw priceDiff * size = 10). calcGrossWithCurrency
    // prices it in EUR.
    expect(calcPnl("FDAX", "LONG", 18000, 18010, 1)).toBe(10);
    expect(calcPnl("FDAX", "LONG", 18000, 18010, 1)).not.toBe(250);
  });

  it("still delegates USD futures roots to tick value", () => {
    // The settlementCurrency check must not break NQ/ES/MNQ.
    expect(calcPnl("NQ", "LONG", 20000, 20010, 1)).toBe(200);
  });
});

describe("getSettlementCurrency - the currency calcPnl actually returns", () => {
  it("marks the European indices that quote their contract size in EUR", () => {
    // getLotMultiplier("DE40") is 1 EURO per point, not 1 USD: booking a DE40
    // result as USD without converting it is off by the EURUSD rate.
    for (const s of ["DE40", "GER40", "DAX", "DAX40", "GER30", "GER40.CASH"]) {
      expect(getSettlementCurrency(s)).toBe("EUR");
    }
    for (const s of ["FRA40", "CAC40", "EU50", "SPA35", "ITA40"]) {
      expect(getSettlementCurrency(s)).toBe("EUR");
    }
  });

  it("marks the non-EUR foreign indices", () => {
    expect(getSettlementCurrency("UK100")).toBe("GBP");
    expect(getSettlementCurrency("SUI20")).toBe("CHF");
    // JPN225 is the worst case: at 1:1 it would book a JPY amount ~150x too big.
    expect(getSettlementCurrency("JPN225")).toBe("JPY");
    expect(getSettlementCurrency("AUS200")).toBe("AUD");
    expect(getSettlementCurrency("HK50")).toBe("HKD");
  });

  it("leaves every USD-settling instrument on USD so conversion is a no-op", () => {
    for (const s of ["NAS100", "US500", "US30", "VIX", "CHN50", "XAUUSD", "GOLD",
                     "USOIL", "UKOIL", "NATGAS", "BTCUSD", "AAPL", "EURUSD", "GBPUSD"]) {
      expect(getSettlementCurrency(s)).toBe("USD");
    }
  });

  it("books a forex pair in its QUOTE currency", () => {
    expect(getSettlementCurrency("EURGBP")).toBe("GBP");
    expect(getSettlementCurrency("GBPJPY")).toBe("JPY");
    expect(getSettlementCurrency("AUDNZD")).toBe("NZD");
  });

  it("names the quote currency of an exotic pair too, instead of USD", () => {
    // Only the eight majors counted as a quote. One lot of EURNOK over 0.01 is
    // 1000 NOK, about 100 USD, and was reported as 1000 USD.
    for (const s of ["EUR/NOK", "EUR/CZK", "EUR/HUF", "EUR/PLN", "EURSEK", "EURTRY", "GBPNOK"]) {
      expect(getSettlementCurrency(s)).toBe(s.slice(-3));
    }
    const r = calcGrossWithCurrency("EURNOK", "LONG", 11.5, 11.51, 1);
    expect(r.gross).toBeCloseTo(1000, 6);
    expect(r.currency).toBe("NOK");
  });

  it("reads a Eurex contract written with a space or a dash", () => {
    // Stripped to FDAX1226 it was no contract any more and counted as USD.
    expect(getSettlementCurrency("FDAX 12-26")).toBe("EUR");
    expect(getSettlementCurrency("FSMI 12-26")).toBe("CHF");
    expect(getSettlementCurrency("fdaxz6")).toBe("EUR");
  });

  it("marks the FTMO indices and stocks that are quoted in EUR", () => {
    for (const s of ["SPN35.cash", "N25.cash", "ADSGn", "AIRF", "ALVG", "BAYGn", "DBKGn", "IBE",
                     "LVMH", "SAN", "SIEGn", "VOWG_p", "TTE", "BMW", "MBG"]) {
      expect(calcGrossWithCurrency(s, "LONG", 100, 101, 1)).toEqual({ gross: 1, currency: "EUR" });
    }
  });

  it("keeps USD-BASE pairs on USD, because calcPnl already divides by the exit price", () => {
    // calcPnl's isUsdBase branch returns USD for these; claiming JPY/CHF/CAD
    // here would convert an amount that is already in USD.
    expect(getSettlementCurrency("USDJPY")).toBe("USD");
    expect(getSettlementCurrency("USDCHF")).toBe("USD");
    expect(getSettlementCurrency("USDCAD")).toBe("USD");
  });

  it("but getInstrumentCurrency reports the real quote currency of those pairs", () => {
    // A gross built with grossDirectionalPnl does NOT divide by the exit price,
    // so pairing it with getSettlementCurrency would book a JPY amount as USD
    // (~150x too large). Guard both halves.
    expect(getInstrumentCurrency("USDJPY")).toBe("JPY");
    expect(getInstrumentCurrency("USDCHF")).toBe("CHF");
    expect(getInstrumentCurrency("USDCAD")).toBe("CAD");
    const gross = grossDirectionalPnl("LONG", 100, 100.5, 1, 100000);
    const viaCalcPnl = calcPnl("USDJPY", "LONG", 100, 100.5, 1);
    expect(gross).toBe(50000);
    expect(Math.round(viaCalcPnl * 100) / 100).toBe(497.51);
    expect(gross).not.toBeCloseTo(viaCalcPnl, 0);
  });

  it("holds both halves for USD-base exotics as well", () => {
    // A grossDirectionalPnl of USDNOK is in NOK, calcPnl's result is in USD.
    for (const quote of ["NOK", "SEK", "PLN", "ZAR", "CNH"]) {
      expect(getInstrumentCurrency("USD" + quote)).toBe(quote);
      expect(getSettlementCurrency("USD" + quote)).toBe("USD");
    }
  });

  it("resolves broker cash-CFD suffixes and non-USD crypto quotes", () => {
    for (const s of ["DE40CASH", "DE40.CASH", "GER40.CASH", "DAX40CASH"]) {
      expect(getInstrumentCurrency(s)).toBe("EUR");
    }
    expect(getInstrumentCurrency("UK100.CASH")).toBe("GBP");
    expect(getInstrumentCurrency("US100.CASH")).toBe("USD");
    expect(getInstrumentCurrency("BTCEUR")).toBe("EUR");
    expect(getInstrumentCurrency("BTCUSD")).toBe("USD");
  });

  it("does not mistake a 6-char non-forex symbol for a pair", () => {
    expect(getSettlementCurrency("BTCUSD")).toBe("USD");
    expect(getSettlementCurrency("XAUUSD")).toBe("USD");
    expect(getSettlementCurrency("XAUEUR")).toBe("EUR");
  });

  it("prices a DE40 short in EUR, to be converted at the EURUSD rate", () => {
    // 10 lots short, 25500 -> 25440: 60 points x 10 lots x EUR 1 = EUR 600.
    const gross = calcPnl("DE40", "SHORT", 25500, 25440, 10);
    expect(gross).toBe(600);
    expect(getSettlementCurrency("DE40")).toBe("EUR");
    // Booked in a USD account at an EURUSD rate of 1.08.
    expect(Math.round(gross * 1.08 * 100) / 100).toBe(648);
  });
});

describe("calcGrossWithCurrency - amount and currency resolved together", () => {
  it("prices a Eurex contract with tick maths, which calcPnl alone refuses to do", () => {
    // FDAX is EUR 25 per point. calcPnl deliberately will not price it (it is
    // synchronous with no FX context) and falls through to the CFD path, so it
    // returns 100 for a 100-point move. 100 points x 1 contract = EUR 2500.
    const r = calcGrossWithCurrency("FDAX", "LONG", 18000, 18100, 1);
    expect(r.gross).toBe(2500);
    expect(r.currency).toBe("EUR");
    expect(calcPnl("FDAX", "LONG", 18000, 18100, 1)).toBe(100);
  });

  it("converts that FDAX gross to 2700 USD at 1.08, and leaves it at 2500 on a EUR account", () => {
    const { gross } = calcGrossWithCurrency("FDAX", "LONG", 18000, 18100, 1);
    expect(Math.round(gross * 1.08 * 100) / 100).toBe(2700);
    expect(Math.round(gross * 1 * 100) / 100).toBe(2500);
  });

  it("names the Swiss contract CHF, not USD", () => {
    expect(calcGrossWithCurrency("FSMI", "LONG", 12000, 12100, 1).currency).toBe("CHF");
  });

  it("agrees with calcPnl for a USD futures contract", () => {
    for (const s of ["NQ", "ES", "MNQ"]) {
      const r = calcGrossWithCurrency(s, "LONG", 20000, 20010, 1);
      expect(r.currency).toBe("USD");
      expect(r.gross).toBe(calcPnl(s, "LONG", 20000, 20010, 1));
    }
  });

  it("agrees with calcPnl for a CFD", () => {
    const r = calcGrossWithCurrency("DE40", "SHORT", 25500, 25440, 10);
    expect(r.currency).toBe("EUR");
    expect(r.gross).toBe(calcPnl("DE40", "SHORT", 25500, 25440, 10));
  });
});

describe("getInstrumentCurrency - futures specs are authoritative", () => {
  it("reports the Eurex settlement currency instead of falling through to USD", () => {
    // getInstrumentSpec("FDAX").lotValue is 25, and those are 25 EUR per point:
    // a USD currency next to that number would state the wrong amount.
    expect(getInstrumentCurrency("FDAX")).toBe("EUR");
    expect(getInstrumentCurrency("FDXM")).toBe("EUR");
    expect(getInstrumentCurrency("FESX")).toBe("EUR");
    expect(getInstrumentCurrency("FGBL")).toBe("EUR");
    expect(getInstrumentCurrency("FSMI")).toBe("CHF");
  });

  it("leaves the US contracts on USD", () => {
    for (const s of ["NQ", "ES", "MNQ", "MES", "MGC"]) {
      expect(getInstrumentCurrency(s)).toBe("USD");
    }
  });

  it("does NOT strip a cent-account suffix", () => {
    // XAUUSDc is a cent-account symbol, where money is reported 100x. For gold
    // that 100x cancels against the 100 oz contract size, so a multiplier of 1
    // is the consistent one; stripping the c would price it 100x too large.
    expect(getInstrumentCurrency("XAUUSDC")).toBe("USD");
    expect(calcPnl("XAUUSDC", "LONG", 4000, 4001, 1)).toBe(1);
    expect(calcPnl("XAUUSD", "LONG", 4000, 4001, 1)).toBe(100);
  });
});

describe("isKnownInstrument", () => {
  it("separates a real 1-per-point index from an unrecognised symbol", () => {
    // getInstrumentSpec returns lotValue 1 for both, so only isKnownInstrument
    // tells a real "1.00 USD per point" from a fallback.
    expect(getInstrumentSpec("NAS100").lotValue).toBe(1);
    expect(getInstrumentSpec("ZZZFAKE").lotValue).toBe(1);
    expect(isKnownInstrument("NAS100")).toBe(true);
    expect(isKnownInstrument("ZZZFAKE")).toBe(false);
  });

  it("knows the instruments it can actually price", () => {
    for (const s of ["DE40", "GER40.CASH", "XAUUSD", "EURUSD", "USDJPY", "GBPCHF", "FDAX", "MNQU6", "BTCUSD", "AAPL"]) {
      expect(isKnownInstrument(s)).toBe(true);
    }
  });

  it("knows the FTMO cash indices", () => {
    // Most of them are 1 per point, which is also the default for an unknown
    // symbol, so the amount alone does not show that they are listed.
    for (const s of ["UK100.cash", "FRA40.cash", "EU50.cash", "AUS200.cash", "HK50.cash", "JP225.cash", "DXY.cash"]) {
      expect(isKnownInstrument(s)).toBe(true);
    }
  });

  it("rejects what only LOOKS priceable", () => {
    // The forex arm prices exotics too, but only a pair of two majors is stated
    // as a fact. The cent-account suffix is excluded for the reason documented
    // in getInstrumentCurrency: its 100x scaling cancels the contract size.
    for (const s of ["USDSEK", "EURTRY", "XAUUSDC", "BANANA", ""]) {
      expect(isKnownInstrument(s)).toBe(false);
    }
    // FTMO's lot for XLMUSD is 100,000, FundedNext's is 100: no fact to state.
    expect(isKnownInstrument("XLMUSD")).toBe(false);
    // Same for copper: 100 at FTMO, 25,000 lb at OANDA.
    expect(isKnownInstrument("XCU/USD")).toBe(false);
  });

  it("knows the metal crosses, priced as metal and quoted in the last three letters", () => {
    // They used to resolve through the forex fallback (100000 per lot), which
    // rejected them here and booked them 1000x (gold) or 20x (silver) too large.
    for (const s of ["XAUJPY", "XAUCHF", "XAGGBP", "XPTEUR", "XPDNZD"]) {
      expect(isKnownInstrument(s)).toBe(true);
    }
    expect(getInstrumentSpec("XAUAUD").lotValue).toBe(100);
    expect(getInstrumentSpec("XAGCAD").lotValue).toBe(5000);
    expect(getInstrumentCurrency("XAUCHF")).toBe("CHF");
    expect(getInstrumentCurrency("XAGJPY")).toBe("JPY");
    // Only the eight majors: a metal in any other currency stays unknown.
    expect(isKnownInstrument("XAUTRY")).toBe(false);
  });

  it("knows the spot energy pairs, priced per barrel and per MMBtu", () => {
    // Same fallback as the metal crosses: 100000 per lot, and rejected here.
    for (const s of ["XTIUSD", "XBRUSD", "XNGUSD"]) {
      expect(isKnownInstrument(s)).toBe(true);
      expect(getInstrumentCurrency(s)).toBe("USD");
    }
    expect(getInstrumentSpec("XTIUSD").lotValue).toBe(100);
    expect(getInstrumentSpec("XNGUSD").lotValue).toBe(10000);
  });

  it("knows the other broker spellings of oil and gas, each with its own lot", () => {
    for (const s of ["USOUSD", "UKOUSD", "WTIUSD", "BCOUSD", "USOIL.cash", "UKOIL.cash", "NATGAS.cash",
                     "BRNUSD", "WTICOUSD", "NGCUSD", "NATGASUSD", "HEATOIL.c"]) {
      expect(isKnownInstrument(s)).toBe(true);
    }
    expect(getInstrumentSpec("WTIUSD").lotValue).toBe(1000);
    expect(getInstrumentSpec("NGCUSD").lotValue).toBe(10000);
    expect(getInstrumentSpec("USOIL.cash").lotValue).toBe(100);
  });

  it("keeps getLotMultiplier's default of 1 for unknown symbols", () => {
    expect(getLotMultiplier("ZZZFAKE")).toBe(1);
    expect(getLotMultiplier("NAS100")).toBe(1);
    expect(getLotMultiplier("XAUUSD")).toBe(100);
    expect(getLotMultiplier("EURUSD")).toBe(100000);
    expect(getLotMultiplier("UK100")).toBe(10);
  });
});

describe("getInstrumentSpec", () => {
  it("uses the futures per-point value and the forex pip size", () => {
    expect(getInstrumentSpec("NQ")).toEqual({ lotValue: 20, pipSize: 1 });
    expect(getInstrumentSpec("FDAX")).toEqual({ lotValue: 25, pipSize: 1 });
    expect(getInstrumentSpec("EURUSD")).toEqual({ lotValue: 100000, pipSize: 0.0001 });
    expect(getInstrumentSpec("USDJPY")).toEqual({ lotValue: 100000, pipSize: 0.01 });
    expect(getInstrumentSpec("GOLD")).toEqual({ lotValue: 100, pipSize: 0.01 });
  });

  it("gives gold, silver, platinum and palladium their metal pip, not the forex 0.0001", () => {
    // XAUUSD and XAGUSD are 6 characters and contain USD, so a loose forex
    // test would claim them: a gold stop would read 100x (silver 10x) too many
    // pips. lotValue is unaffected.
    for (const s of ["XAUUSD", "XAUEUR", "XAUGBP"]) {
      expect(getInstrumentSpec(s)).toEqual({ lotValue: 100, pipSize: 0.01 });
    }
    for (const s of ["XAGUSD", "XAGEUR"]) {
      expect(getInstrumentSpec(s)).toEqual({ lotValue: 5000, pipSize: 0.001 });
    }
    // XPTUSD and XPDUSD fell into the same forex test (0.0001, 100x too many
    // pips). Both trade like gold, in USD per ounce with a 100 oz lot.
    for (const s of ["XPTUSD", "PLATINUM", "XPTEUR", "XPDUSD", "PALLADIUM", "XPDGBP"]) {
      expect(getInstrumentSpec(s)).toEqual({ lotValue: 100, pipSize: 0.01 });
    }
  });

  it("gives a coin or an oil name no forex pip", () => {
    // BTCUSD had a pip of 0.0001: 10 million pips for a stop 1,000 USD away.
    expect(getInstrumentSpec("BTCUSD")).toEqual({ lotValue: 1, pipSize: 1 });
    expect(getInstrumentSpec("XTIUSD")).toEqual({ lotValue: 100, pipSize: 1 });
    expect(getInstrumentSpec("USDSEK")).toEqual({ lotValue: 100000, pipSize: 0.0001 });
  });
});

describe("MT5 netting: a positive (carry) swap adds to pnl and is NOT a fee", () => {
  //   pnl  = profit + swap + commission   (all signed; negative = charged)
  //   fees = |commission| + max(0, -swap) (only the charged side is a cost)

  it("a +3 carry swap increases net pnl and is excluded from fees", () => {
    const { pnl, fees } = netMt5Deal(100, 3, -2);
    expect(pnl).toBe(101);
    expect(fees).toBe(2);
  });

  it("charged swap + commission reduce net pnl and are counted as fees", () => {
    const { pnl, fees } = netMt5Deal(100, -2.5, -4);
    expect(pnl).toBe(93.5);
    expect(fees).toBe(6.5);
  });

  it("netMt5Deals sums the deals of a position and ignores non-finite values", () => {
    const { pnl, fees } = netMt5Deals([
      { profit: 100, swap: 3, commission: -2 },
      { profit: -50, swap: -1, commission: -2 },
      { profit: Number.NaN, swap: Infinity },
    ]);
    expect(pnl).toBe(48);
    expect(fees).toBe(5);
  });
});

describe("fee invariants (fees >= 0, pnl = gross - fees)", () => {
  it("normalizeFees returns a finite non-negative magnitude", () => {
    expect(normalizeFees(-50)).toBe(50); // sign-flipped fee must not ADD to pnl
    expect(normalizeFees("12.5")).toBe(12.5);
    expect(normalizeFees(0)).toBe(0);
    expect(normalizeFees(NaN)).toBe(0);
    expect(normalizeFees(Infinity)).toBe(0);
    expect(normalizeFees(undefined)).toBe(0);
    expect(normalizeFees(null)).toBe(0);
  });

  it("calcFuturesPnl subtracts fees from gross", () => {
    const gross = calcFuturesPnl("LONG", 18000, 18010, 1, 0.25, 5, 0);
    const net = calcFuturesPnl("LONG", 18000, 18010, 1, 0.25, 5, 7.5);
    expect(net).toBe(gross - 7.5);
  });
});

describe("calcStatus is three-way (a net-zero scratch is BREAKEVEN, not LOSS)", () => {
  it("returns WIN for positive P&L", () => {
    expect(calcStatus(100)).toBe("WIN");
    expect(calcStatus(0.01)).toBe("WIN");
  });

  it("returns LOSS for negative P&L", () => {
    expect(calcStatus(-1)).toBe("LOSS");
    expect(calcStatus(-1000)).toBe("LOSS");
  });

  it("returns BREAKEVEN for zero P&L", () => {
    expect(calcStatus(0)).toBe("BREAKEVEN");
  });
});
