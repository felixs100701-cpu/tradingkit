import { describe, it, expect } from "vitest";
import { normalizeSymbol } from "../src/symbols.js";

describe("normalizeSymbol", () => {
  it("collapses gold cent-account variant XAUUSDC to XAUUSD", () => {
    expect(normalizeSymbol("XAUUSDC")).toBe("XAUUSD");
  });

  it("maps NAS100 aliases to the NDX canonical", () => {
    expect(normalizeSymbol("NAS100")).toBe("NDX");
    expect(normalizeSymbol("USTEC")).toBe("NDX");
    expect(normalizeSymbol("US100")).toBe("NDX");
  });

  it("maps DAX aliases to the DAX canonical", () => {
    expect(normalizeSymbol("DAX40")).toBe("DAX");
    expect(normalizeSymbol("GER40")).toBe("DAX");
  });

  it("strips separators and uppercases (EUR/USD -> EURUSD)", () => {
    expect(normalizeSymbol("eur/usd")).toBe("EURUSD");
  });

  it("maps BTCUSDT to the BTCUSD canonical", () => {
    expect(normalizeSymbol("BTCUSDT")).toBe("BTCUSD");
  });

  it("passes unknown symbols through cleaned + uppercased", () => {
    expect(normalizeSymbol("weird-thing")).toBe("WEIRDTHING");
  });
});
