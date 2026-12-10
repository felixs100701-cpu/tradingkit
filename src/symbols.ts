/**
 * Broker symbol normalization.
 *
 * Brokers and prop firms name the same instrument differently: NAS100, US100,
 * USTEC and NDX100 are all the Nasdaq 100, XAUUSDC is gold on a cent account,
 * "EUR/USD" and "eur-usd" are EURUSD. normalizeSymbol() collapses those
 * variants into one canonical symbol so trades can be grouped and compared
 * across brokers.
 *
 * Only a hand-checked alias list is mapped. Anything else comes back cleaned
 * (uppercased, separators removed) but otherwise unchanged, so an unknown
 * symbol is never guessed into the wrong instrument.
 */

// Cleaned (uppercased, separators removed) alias -> canonical symbol.
const CANONICAL_ALIASES: Record<string, string> = {
  // Gold (spot). XAUUSDC is the cent-account variant: same instrument, the 100x
  // money scaling of cent accounts is not a symbol concern.
  XAUUSDC: "XAUUSD", XAU: "XAUUSD", XAUUSD: "XAUUSD", GOLD: "XAUUSD",
  // Nasdaq 100
  NAS100: "NDX", NDX100: "NDX", NDX: "NDX", USTEC: "NDX", USTECH: "NDX", US100: "NDX",
  // S&P 500
  US500: "SPX", SPX500: "SPX", SPX: "SPX", US500CASH: "SPX", SP500: "SPX",
  // DAX (Germany 40)
  DAX40: "DAX", DAX: "DAX", GER40: "DAX", GER30: "DAX", DE40: "DAX", DE30: "DAX",
  // Bitcoin
  BTCUSD: "BTCUSD", BTCUSDT: "BTCUSD", XBTUSD: "BTCUSD",
};

/**
 * Canonical symbol for a broker symbol: "NAS100" -> "NDX", "eur/usd" ->
 * "EURUSD", "XAUUSDC" -> "XAUUSD". Unknown symbols come back uppercased with
 * spaces, slashes, dashes and underscores removed.
 *
 * Use it to group and compare trades. Price them with the broker's own symbol:
 * the PnL functions treat a cent-account "XAUUSDc" differently from "XAUUSD".
 */
export function normalizeSymbol(raw: string): string {
  const cleaned = (raw || "").toUpperCase().replace(/[\s/\-_]/g, "");
  return CANONICAL_ALIASES[cleaned] ?? cleaned;
}
