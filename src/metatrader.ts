/**
 * MetaTrader 4/5 statement and report parsing.
 *
 * parseHtmlReport() turns an MT4 "Statement" or an MT5 "Trade History Report"
 * saved as HTML (.htm/.html) into a plain { headers, rows } table of the closed
 * trades: the same shape a CSV parser produces, so one row mapper can handle
 * both. No HTML library: MetaTrader reports are machine-generated tables, and a
 * tag-strip pass is enough and keeps this dependency-free.
 *
 * The scans are indexOf loops, linear in the input. Lazy regexes would rescan
 * to the end of the text for every unclosed tag, so a crafted 1 MB file of
 * "<table>" took 20 seconds or more.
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

// Same result as html.replace(/<[^>]*>/g, " "): a "<" runs to the first ">"
// after it; once a "<" has no ">" after it, no later "<" has one either, so
// the rest stays as is.
function stripTags(s: string): string {
  let out = "";
  let i = 0;
  let lt: number;
  while ((lt = s.indexOf("<", i)) !== -1) {
    const gt = s.indexOf(">", lt + 1);
    if (gt === -1) break;
    out += s.slice(i, lt) + " ";
    i = gt + 1;
  }
  return out + s.slice(i);
}

function cellText(html: string): string {
  return decodeEntities(stripTags(html)).replace(/\s+/g, " ").trim();
}

/** Quick check whether a text is HTML (e.g. a MetaTrader report) rather than CSV. */
export function looksLikeHtml(text: string): boolean {
  const head = text.slice(0, 2000).toLowerCase();
  return head.includes("<!doctype") || head.includes("<html") || head.includes("<table");
}

// ASCII-only lowercase: same length as the input (String#toLowerCase can grow,
// e.g. U+0130), and the old non-unicode /i regexes never folded non-ASCII
// letters onto these ASCII tag names.
const asciiLower = (s: string) => s.replace(/[A-Z]+/g, (m) => m.toLowerCase());

const isDH = (c: number) => c === 100 /* d */ || c === 104 /* h */;
const anyOpen = () => true;

// Next element in `lower` from `from`, equivalent to one exec() of the old
// /<open[^>]*>([\s\S]*?)<close>/gi regex on the same string:
// - the open tag ends at the FIRST ">" after it, and both that ">" and the
//   whole close tag lie inside `lower` (callers pass the parent's content
//   slice, as the old regexes ran on the parent's match; a slice rather than
//   an end index, because indexOf would search past an end index to the end
//   of the file, once per table or row);
// - the close search starts after that ">", and the content ends at the FIRST
//   matching close tag;
// - an open tag without ">" or without a close tag returns null and the
//   caller's loop ends, exactly like exec() returning null: every later open
//   tag would fail the same way. Not rescanning for them keeps this linear.
// Candidates rejected by okOpen / okClose advance by one character.
function nextElement(
  lower: string,
  from: number,
  open: string,
  close: string,
  closeLen: number,
  okOpen: (o: number) => boolean,
  okClose: (k: number) => boolean,
): [contentStart: number, contentEnd: number, next: number] | null {
  let o = lower.indexOf(open, from);
  while (o !== -1 && !okOpen(o)) o = lower.indexOf(open, o + 1);
  if (o === -1) return null;
  const gt = lower.indexOf(">", o + open.length);
  if (gt === -1) return null;
  let k = lower.indexOf(close, gt + 1);
  while (k !== -1 && !okClose(k)) k = lower.indexOf(close, k + 1);
  if (k === -1) return null;
  return [gt + 1, k, k + closeLen];
}

// tables -> rows -> cell texts. Exported from this module for the equivalence
// test; the package entry point does not re-export it.
export function extractTables(text: string): string[][][] {
  const lower = asciiLower(text);
  const tables: string[][][] = [];
  let t: ReturnType<typeof nextElement>;
  let ti = 0;
  while ((t = nextElement(lower, ti, "<table", "</table>", 8, anyOpen, anyOpen))) {
    ti = t[2];
    const tableLower = lower.slice(t[0], t[1]);
    const tableText = text.slice(t[0], t[1]);
    const rows: string[][] = [];
    let r: ReturnType<typeof nextElement>;
    let ri = 0;
    while ((r = nextElement(tableLower, ri, "<tr", "</tr>", 5, anyOpen, anyOpen))) {
      ri = r[2];
      const rowLower = tableLower.slice(r[0], r[1]);
      const rowText = tableText.slice(r[0], r[1]);
      const cells: string[] = [];
      let c: ReturnType<typeof nextElement>;
      let ci = 0;
      while ((c = nextElement(
        rowLower, ci, "<t", "</t", 5,
        (o) => isDH(rowLower.charCodeAt(o + 2)),
        (k) => isDH(rowLower.charCodeAt(k + 3)) && rowLower.charCodeAt(k + 4) === 62 /* > */,
      ))) {
        ci = c[2];
        cells.push(cellText(rowText.slice(c[0], c[1])));
      }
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
