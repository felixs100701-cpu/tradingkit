/**
 * Futures contract specifications (tick size, tick value, contract size,
 * settlement currency) for common CME, CBOT, NYMEX, COMEX and Eurex contracts,
 * plus parsing of contract-month suffixes.
 *
 * Values were cross-checked against the CME contract specifications on
 * 2026-05-25. Invariant for every entry, enforced by the tests:
 * tickValue = tickSize x contractSize (MNQ: 0.25 x 2 = 0.50 USD per tick,
 * NQ: 0.25 x 20 = 5.00 USD per tick).
 */

export type FuturesSpec = {
  exchange: string;
  tickSize: number;
  tickValue: number;
  contractSize: number;
  // Currency the contract settles in = the currency tickValue is denominated
  // in. Absent means 'USD' (every US-exchange contract here). Eurex index/bond
  // futures settle in EUR, the SMI in CHF. calcPnl() skips non-USD specs (it
  // has no FX context); use calcGrossWithCurrency() for them.
  settlementCurrency?: 'USD' | 'EUR' | 'CHF';
};

export const FUTURES_SYMBOLS: Record<string, FuturesSpec> = {
  NQ:  { exchange: 'CME',   tickSize: 0.25,      tickValue: 5,       contractSize: 20       },
  MNQ: { exchange: 'CME',   tickSize: 0.25,      tickValue: 0.50,    contractSize: 2        },
  ES:  { exchange: 'CME',   tickSize: 0.25,      tickValue: 12.5,    contractSize: 50       },
  MES: { exchange: 'CME',   tickSize: 0.25,      tickValue: 1.25,    contractSize: 5        },
  RTY: { exchange: 'CME',   tickSize: 0.10,      tickValue: 5,       contractSize: 50       },
  M2K: { exchange: 'CME',   tickSize: 0.10,      tickValue: 0.50,    contractSize: 5        },
  YM:  { exchange: 'CBOT',  tickSize: 1,         tickValue: 5,       contractSize: 5        },
  MYM: { exchange: 'CBOT',  tickSize: 1,         tickValue: 0.50,    contractSize: 0.5      },
  CL:  { exchange: 'NYMEX', tickSize: 0.01,      tickValue: 10,      contractSize: 1000     },
  MCL: { exchange: 'NYMEX', tickSize: 0.01,      tickValue: 1,       contractSize: 100      },
  GC:  { exchange: 'COMEX', tickSize: 0.10,      tickValue: 10,      contractSize: 100      },
  MGC: { exchange: 'COMEX', tickSize: 0.10,      tickValue: 1,       contractSize: 10       },
  SI:  { exchange: 'COMEX', tickSize: 0.005,     tickValue: 25,      contractSize: 5000     },
  SIL: { exchange: 'COMEX', tickSize: 0.005,     tickValue: 5,       contractSize: 1000     },
  // Treasuries. contractSize here is the PnL multiplier ($/full-point = tickValue/tickSize = 1000),
  // NOT the bond face value (100,000) - contractSize is never used in PnL math, only as a label.
  ZB:  { exchange: 'CBOT',  tickSize: 0.03125,   tickValue: 31.25,   contractSize: 1000     },
  ZN:  { exchange: 'CBOT',  tickSize: 0.015625,  tickValue: 15.625,  contractSize: 1000     },
  ZF:  { exchange: 'CBOT',  tickSize: 0.0078125, tickValue: 7.8125,  contractSize: 1000     },
  UB:  { exchange: 'CBOT',  tickSize: 0.03125,   tickValue: 31.25,   contractSize: 1000     },
  TN:  { exchange: 'CBOT',  tickSize: 0.015625,  tickValue: 15.625,  contractSize: 1000     },
  ZT:  { exchange: 'CBOT',  tickSize: 0.0078125, tickValue: 15.625,  contractSize: 2000     },
  // FX futures (CME, settle in USD - safe to value in USD here).
  '6E':{ exchange: 'CME',   tickSize: 0.00005,   tickValue: 6.25,    contractSize: 125000   },
  '6J':{ exchange: 'CME',   tickSize: 0.0000005, tickValue: 6.25,    contractSize: 12500000 },
  '6A':{ exchange: 'CME',   tickSize: 0.0001,    tickValue: 10,      contractSize: 100000   },
  '6B':{ exchange: 'CME',   tickSize: 0.0001,    tickValue: 6.25,    contractSize: 62500    },
  '6C':{ exchange: 'CME',   tickSize: 0.00005,   tickValue: 5,       contractSize: 100000   },
  '6S':{ exchange: 'CME',   tickSize: 0.0001,    tickValue: 12.5,    contractSize: 125000   },
  '6N':{ exchange: 'CME',   tickSize: 0.0001,    tickValue: 10,      contractSize: 100000   },
  '6M':{ exchange: 'CME',   tickSize: 0.00001,   tickValue: 5,       contractSize: 500000   },
  M6E: { exchange: 'CME',   tickSize: 0.0001,    tickValue: 1.25,    contractSize: 12500    },
  M6A: { exchange: 'CME',   tickSize: 0.0001,    tickValue: 1,       contractSize: 10000    },
  M6B: { exchange: 'CME',   tickSize: 0.0001,    tickValue: 0.625,   contractSize: 6250     },
  // Metals (COMEX/NYMEX, USD).
  HG:  { exchange: 'COMEX', tickSize: 0.0005,    tickValue: 12.5,    contractSize: 25000    },
  MHG: { exchange: 'COMEX', tickSize: 0.0005,    tickValue: 1.25,    contractSize: 2500     },
  PL:  { exchange: 'NYMEX', tickSize: 0.10,      tickValue: 5,       contractSize: 50       },
  PA:  { exchange: 'NYMEX', tickSize: 0.10,      tickValue: 10,      contractSize: 100      },
  // Grains / oilseeds (CBOT, USD, quoted in cents-per-bushel like 450.0).
  ZC:  { exchange: 'CBOT',  tickSize: 0.25,      tickValue: 12.5,    contractSize: 50       },
  ZS:  { exchange: 'CBOT',  tickSize: 0.25,      tickValue: 12.5,    contractSize: 50       },
  ZW:  { exchange: 'CBOT',  tickSize: 0.25,      tickValue: 12.5,    contractSize: 50       },
  ZL:  { exchange: 'CBOT',  tickSize: 0.01,      tickValue: 6,       contractSize: 600      },
  ZM:  { exchange: 'CBOT',  tickSize: 0.10,      tickValue: 10,      contractSize: 100      },
  NG:  { exchange: 'NYMEX', tickSize: 0.001,     tickValue: 10,      contractSize: 10000    },
  // Refined products (NYMEX, USD, quoted in $/gallon on 42,000 gallons).
  RB:  { exchange: 'NYMEX', tickSize: 0.0001,    tickValue: 4.2,     contractSize: 42000    },
  HO:  { exchange: 'NYMEX', tickSize: 0.0001,    tickValue: 4.2,     contractSize: 42000    },
  // Crypto futures (CME micros, USD).
  MBT: { exchange: 'CME',   tickSize: 5,         tickValue: 0.50,    contractSize: 0.1      },
  MET: { exchange: 'CME',   tickSize: 0.50,      tickValue: 0.05,    contractSize: 0.1      },
  // Nikkei 225 (CME, USD-denominated).
  NKD: { exchange: 'CME',   tickSize: 5,         tickValue: 25,      contractSize: 5        },
  // EU index/bond futures (Eurex). These settle in EUR/CHF, NOT USD: their
  // tickValue is a EUR/CHF amount, so convert the PnL into the account
  // currency yourself. tickValue = tickSize x contractSize holds (FDAX: 1 x 25
  // = EUR 25/point), like the entries above; contractSize doubles as the
  // per-point multiplier.
  FDAX: { exchange: 'EUREX', tickSize: 1,    tickValue: 25, contractSize: 25,   settlementCurrency: 'EUR' },
  FDXM: { exchange: 'EUREX', tickSize: 1,    tickValue: 5,  contractSize: 5,    settlementCurrency: 'EUR' },
  FESX: { exchange: 'EUREX', tickSize: 1,    tickValue: 10, contractSize: 10,   settlementCurrency: 'EUR' },
  FGBL: { exchange: 'EUREX', tickSize: 0.01, tickValue: 10, contractSize: 1000, settlementCurrency: 'EUR' },
  FSMI: { exchange: 'EUREX', tickSize: 1,    tickValue: 10, contractSize: 10,   settlementCurrency: 'CHF' },
};

// Contract symbols come as root + month code + year ("MNQM6", "MNQU26", the
// Tradovate style) or root + "MM-YY" ("MNQ 09-26", "ES 12-25", "MNQ09-26", the
// NinjaTrader desktop style). Strip either suffix to get the root symbol.
export function stripContractMonth(symbol: string): string {
  return symbol
    .replace(/\s*\d{2}-\d{2}$/, '')          // NinjaTrader "MNQ 09-26" / "MNQ09-26"
    .replace(/[FGHJKMNQUVXZ]\d{1,2}$/, '')   // Tradovate "MNQM6" / "MNQU26"
    .trim()
    .toUpperCase();
}

/**
 * Spec of a futures root or contract symbol ("NQ", "MNQU6", "ES 12-25"), or
 * null. Lenient: a CFD name shaped like a contract ("ESX50") resolves to the
 * root it happens to start with ("ES"). Use resolveFuturesContract() when the
 * input may be a CFD name.
 */
export function getFuturesSpecs(symbol: string): FuturesSpec | null {
  return FUTURES_SYMBOLS[stripContractMonth(symbol)] ?? null;
}

/** Month code and year of a contract symbol ("MNQU6" -> "U6"), or null. */
export function extractContractMonth(symbol: string): string | null {
  const match = symbol.match(/([FGHJKMNQUVXZ]\d{1,2})$/);
  return match ? match[1] : null;
}

// Contract month the way Tradovate spells it ("MNQU6", "MNQU26") or NinjaTrader
// desktop does ("MNQ 09-26"). The year is one digit or starts with 2, so CFD
// names such as "ESX50" or "DAX40" never read as a contract (stripContractMonth
// turns ESX50 into "ES").
export const STRICT_CONTRACT_SUFFIX = /(?:[FGHJKMNQUVXZ](?:2\d|\d)|\s*\d{2}-\d{2})$/;

/** Futures contract behind a broker symbol, or null for anything else (CFDs, FX, ".cash" names). */
export function resolveFuturesContract(symbol: string): { spec: FuturesSpec; contractMonth: string | null } | null {
  const s = (symbol ?? "").trim().toUpperCase();
  const spec = FUTURES_SYMBOLS[s.replace(STRICT_CONTRACT_SUFFIX, "").trim()];
  if (!spec) return null;
  const month = s.match(/[FGHJKMNQUVXZ](?:2\d|\d)$/);
  return { spec, contractMonth: month ? month[0] : null };
}
