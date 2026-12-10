/**
 * MetaTrader 4/5 statement and report parsing.
 *
 * parseHtmlReport() turns an MT4 "Statement" or an MT5 "Trade History Report"
 * saved as HTML (.htm/.html) into a plain { headers, rows } table of the closed
 * trades: the same shape a CSV parser produces, so one row mapper can handle
 * both. No HTML library: MetaTrader reports are machine-generated tables, and a
 * tag-strip regex pass is enough and keeps this dependency-free.
 */

const NAMED_ENTITIES: Record<string, string> = {
  "&nbsp;": " ",
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
};

function decodeEntities(s: string): string {
  return s
    .replace(/&(?:nbsp|amp|lt|gt|quot|#39);/g, (m) => NAMED_ENTITIES[m] ?? m)
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(parseInt(n, 10)));
}

function cellText(html: string): string {
  return decodeEntities(html.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

/** Quick check whether a text is HTML (e.g. a MetaTrader report) rather than CSV. */
export function looksLikeHtml(text: string): boolean {
  const head = text.slice(0, 2000).toLowerCase();
  return head.includes("<!doctype") || head.includes("<html") || head.includes("<table");
}

// tables -> rows -> cell texts
function extractTables(text: string): string[][][] {
  const tables: string[][][] = [];
  const tableRe = /<table[^>]*>([\s\S]*?)<\/table>/gi;
  let tm: RegExpExecArray | null;
  while ((tm = tableRe.exec(text))) {
    const rows: string[][] = [];
    const rowRe = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
    let rm: RegExpExecArray | null;
    while ((rm = rowRe.exec(tm[1]))) {
      const cells: string[] = [];
      const cellRe = /<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi;
      let cm: RegExpExecArray | null;
      while ((cm = cellRe.exec(rm[1]))) cells.push(cellText(cm[1]));
      if (cells.length > 0) rows.push(cells);
    }
    if (rows.length > 0) tables.push(rows);
  }
  return tables;
}

const norm = (h: string) => h.toLowerCase().replace(/\s+/g, "");

// German MetaTrader terminals localize report headers. They are mapped onto
// the English names; S/L and T/P stay untranslated in MT reports. More
// languages are welcome as contributions.
const HEADER_ALIASES: Record<string, string> = {
  "zeit": "Time",
  "eröffnungszeit": "Open Time",
  "eroeffnungszeit": "Open Time",
  "öffnungszeit": "Open Time",
  "oeffnungszeit": "Open Time",
  "schließzeit": "Close Time",
  "schliesszeit": "Close Time",
  "schlusszeit": "Close Time",
  "typ": "Type",
  "größe": "Size",
  "groesse": "Size",
  "grösse": "Size",
  "volumen": "Volume",
  "kurs": "Price",
  "preis": "Price",
  "provision": "Commission",
  "kommission": "Commission",
  "gebühren": "Commission",
  "gebuehren": "Commission",
  "steuern": "Taxes",
  "gewinn": "Profit",
  "instrument": "Item",
  "auftrag": "Order",
};

function canonicalizeHeader(cell: string): string {
  return HEADER_ALIASES[norm(cell)] ?? cell;
}

// Scores how much a row looks like the column-header row of an MT4 statement
// ("Ticket, Open Time, Type, Size, Item, Price, S/L, T/P, Close Time, Price,
// ..., Profit" - or positional duplicate "Time"/"Price" headers) or an MT5
// report Positions section ("Time, Position, Symbol, Type, Volume, Price,
// S/L, T/P, Time, Price, Commission, Swap, Profit").
function scoreHeader(cells: string[]): number {
  const n = cells.map((c) => norm(canonicalizeHeader(c)));
  let score = 0;
  if (n.some((c) => c === "item" || c === "symbol")) score += 2;
  if (n.some((c) => c === "type")) score += 2;
  if (n.filter((c) => c === "time").length >= 2) score += 2;
  if (n.filter((c) => c === "price").length >= 2) score += 2;
  if (n.some((c) => c === "s/l")) score += 2;
  if (n.some((c) => c === "t/p")) score += 2;
  if (n.some((c) => c === "opentime")) score += 2;
  if (n.some((c) => c === "closetime")) score += 2;
  if (n.some((c) => c === "profit")) score += 1;
  if (n.some((c) => c === "size" || c === "volume" || c === "lots")) score += 1;
  if (n.some((c) => c === "commission")) score += 1;
  return score;
}

const HEADER_MIN_SCORE = 6;

/**
 * Extracts the closed-trades table of an MT4/MT5 HTML report.
 *
 * Strategy: find the best-scoring header row across all tables, then collect
 * the data rows that follow it, stopping at the next header-like row (MT4
 * statements repeat headers for the "Open Trades" / "Working Orders"
 * sections; MT5 reports chain "Orders" / "Deals" sections after "Positions").
 * Section-title and summary rows are dropped by the cell-count filter.
 * Returns empty headers and rows when no trades table is found.
 */
export function parseHtmlReport(text: string): { headers: string[]; rows: string[][] } {
  const tables = extractTables(text);

  let best: { table: string[][]; index: number; score: number } | null = null;
  for (const table of tables) {
    for (let i = 0; i < table.length; i++) {
      const score = scoreHeader(table[i]);
      if (score >= HEADER_MIN_SCORE && (!best || score > best.score)) {
        best = { table, index: i, score };
      }
    }
  }
  if (!best) return { headers: [], rows: [] };

  // Canonicalize localized (German) header names to the English column set.
  const headers = best.table[best.index].map(canonicalizeHeader);
  const headerKey = best.table[best.index].map(norm).join("|");
  const rows: string[][] = [];

  for (let i = best.index + 1; i < best.table.length; i++) {
    const row = best.table[i];
    // Next section's header row (repeated or different) ends the data block.
    if (scoreHeader(row) >= HEADER_MIN_SCORE || row.map(norm).join("|") === headerKey) break;
    // Section titles / summary rows use colspans and carry far fewer cells.
    if (row.length < headers.length - 2) continue;
    rows.push(row);
  }

  return { headers, rows };
}
