import { describe, it, expect } from "vitest";
import {
  FUTURES_SYMBOLS,
  extractContractMonth,
  getFuturesSpecs,
  resolveFuturesContract,
  stripContractMonth,
} from "../src/futures.js";

describe("FUTURES_SYMBOLS", () => {
  it("keeps tickValue = tickSize * contractSize for every contract", () => {
    for (const [root, s] of Object.entries(FUTURES_SYMBOLS)) {
      expect(s.tickValue, root).toBeCloseTo(s.tickSize * s.contractSize, 6);
    }
  });
});

describe("getFuturesSpecs - coverage + parsing", () => {
  it("resolves FX / metal / grain roots", () => {
    expect(getFuturesSpecs("6A")).not.toBeNull();
    expect(getFuturesSpecs("HG")).not.toBeNull();
    expect(getFuturesSpecs("ZC")).not.toBeNull();
  });

  it("returns null for CFD/forex symbols so they keep the CFD multiplier", () => {
    expect(getFuturesSpecs("NAS100")).toBeNull();
    expect(getFuturesSpecs("XAUUSD")).toBeNull();
    expect(getFuturesSpecs("EURUSD")).toBeNull();
  });

  it("strips NinjaTrader-style spaced/dashed month suffixes", () => {
    expect(stripContractMonth("MNQ 09-26")).toBe("MNQ");
    expect(stripContractMonth("ES 12-25")).toBe("ES");
    expect(stripContractMonth("MNQ09-26")).toBe("MNQ");
  });
});

describe("getFuturesSpecs - EU index/bond futures (Eurex, non-USD settlement)", () => {
  const EU = {
    FDAX: { tickSize: 1, tickValue: 25, contractSize: 25, settlementCurrency: "EUR" },
    FDXM: { tickSize: 1, tickValue: 5, contractSize: 5, settlementCurrency: "EUR" },
    FESX: { tickSize: 1, tickValue: 10, contractSize: 10, settlementCurrency: "EUR" },
    FGBL: { tickSize: 0.01, tickValue: 10, contractSize: 1000, settlementCurrency: "EUR" },
    FSMI: { tickSize: 1, tickValue: 10, contractSize: 10, settlementCurrency: "CHF" },
  } as const;

  it("resolves each EU root with the correct spec + settlementCurrency", () => {
    for (const [root, want] of Object.entries(EU)) {
      const s = getFuturesSpecs(root);
      expect(s, root).not.toBeNull();
      expect(s!.tickSize, root).toBe(want.tickSize);
      expect(s!.tickValue, root).toBe(want.tickValue);
      expect(s!.contractSize, root).toBe(want.contractSize);
      expect(s!.settlementCurrency, root).toBe(want.settlementCurrency);
    }
  });

  it("strips the Eurex contract-month suffix (FDAXM6 -> FDAX)", () => {
    expect(stripContractMonth("FDAXM6")).toBe("FDAX");
    expect(stripContractMonth("FESXU5")).toBe("FESX");
    expect(getFuturesSpecs("FDAXZ26")?.settlementCurrency).toBe("EUR");
  });

  it("keeps US futures roots on USD (absent settlementCurrency)", () => {
    // Absent means USD, which makes a conversion a no-op on USD accounts.
    expect(getFuturesSpecs("NQ")?.settlementCurrency).toBeUndefined();
    expect(getFuturesSpecs("6E")?.settlementCurrency).toBeUndefined();
  });
});

describe("resolveFuturesContract", () => {
  it("resolves Tradovate and NinjaTrader contract symbols", () => {
    expect(resolveFuturesContract("MNQU6")).toEqual({ spec: FUTURES_SYMBOLS.MNQ, contractMonth: "U6" });
    expect(resolveFuturesContract("MNQU26")?.contractMonth).toBe("U26");
    expect(resolveFuturesContract("6EH7")?.spec).toBe(FUTURES_SYMBOLS["6E"]);
    expect(resolveFuturesContract("MNQ 09-26")).toEqual({ spec: FUTURES_SYMBOLS.MNQ, contractMonth: null });
    expect(resolveFuturesContract("es")).toEqual({ spec: FUTURES_SYMBOLS.ES, contractMonth: null });
  });

  it("returns null for CFD names, even contract-shaped ones", () => {
    for (const s of ["ESX50", "DAX40", "NAS100", "US500.cash", "EURUSD", ""]) {
      expect(resolveFuturesContract(s), s).toBeNull();
    }
    // getFuturesSpecs is the lenient one: it reads ESX50 as ES.
    expect(getFuturesSpecs("ESX50")).toBe(FUTURES_SYMBOLS.ES);
  });
});

describe("extractContractMonth", () => {
  it("returns the month code and year, or null", () => {
    expect(extractContractMonth("MNQU6")).toBe("U6");
    expect(extractContractMonth("ESZ25")).toBe("Z25");
    expect(extractContractMonth("NQ")).toBeNull();
  });
});
