import { describe, it, expect } from "vitest";
import { extractTables, parseHtmlReport } from "../src/metatrader.js";

// The HTML report parser must stay linear on crafted input. Lazy regexes
// rescan to the end of the input for every unclosed tag (1 MB of "<table>"
// took 20 seconds or more). The bound below is far above what the linear
// scan needs (milliseconds) and far below what the regex version needs.
const BOUND_MS = 2000;
const MB = 1024 * 1024;

// Date.now(), not performance.now(): the package typechecks against plain
// ES2022 without Node types, and milliseconds are plenty for this bound.
function timed<T>(fn: () => T): { value: T; ms: number } {
  const t0 = Date.now();
  const value = fn();
  return { value, ms: Date.now() - t0 };
}

describe("parseHtmlReport - crafted input stays linear", () => {
  it("1 MB of unclosed <table> tags", () => {
    const input = "<table>".repeat(Math.ceil(MB / 7));
    const { value, ms } = timed(() => parseHtmlReport(input));
    expect(value).toEqual({ headers: [], rows: [] });
    expect(ms).toBeLessThan(BOUND_MS);
  });

  it("one table holding 1 MB of unclosed <tr> tags", () => {
    const input = "<table>" + "<tr>".repeat(Math.ceil(MB / 4)) + "</table>";
    const { value, ms } = timed(() => parseHtmlReport(input));
    expect(value).toEqual({ headers: [], rows: [] });
    expect(ms).toBeLessThan(BOUND_MS);
  });

  it("one row holding 1 MB of unclosed <td> tags", () => {
    const input = "<table><tr>" + "<td>".repeat(Math.ceil(MB / 4)) + "</tr></table>";
    const { value, ms } = timed(() => parseHtmlReport(input));
    expect(value).toEqual({ headers: [], rows: [] });
    expect(ms).toBeLessThan(BOUND_MS);
  });

  it("one cell holding 256 KB of '<' without '>'", () => {
    const input = "<table><tr><td>" + "<".repeat(256 * 1024) + "</td></tr></table>";
    const { value, ms } = timed(() => extractTables(input));
    // The cell content (sliced before "</td>") has no ">", so stripTags keeps
    // all 256K "<" as text.
    expect(value).toHaveLength(1);
    expect(value[0][0][0]).toHaveLength(256 * 1024);
    expect(ms).toBeLessThan(BOUND_MS);
  });
});

// Reference: the earlier regex implementation, kept verbatim so the linear
// scan is checked against it output for output.
const NAMED: Record<string, string> = {
  "&nbsp;": " ",
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
};
function oldDecodeEntities(s: string): string {
  return s
    .replace(/&(?:nbsp|amp|lt|gt|quot|#39);/g, (m) => NAMED[m] ?? m)
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(parseInt(n, 10)));
}
function oldCellText(html: string): string {
  return oldDecodeEntities(html.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}
function oldExtractTables(text: string): string[][][] {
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
      while ((cm = cellRe.exec(rm[1]))) cells.push(oldCellText(cm[1]));
      if (cells.length > 0) rows.push(cells);
    }
    if (rows.length > 0) tables.push(rows);
  }
  return tables;
}

const FIXTURES = [
  `<html><body><table border="1" cellspacing="0">
<tr><td colspan="14"><b>Account: 12345</b></td></tr>
<tr align="center" bgcolor="#C0C0C0"><td>Ticket</td><td>Open Time</td><td>Type</td><td>Size</td><td>Item</td><td>Price</td><td>S / L</td><td>T / P</td><td>Close Time</td><td>Price</td><td>Commission</td><td>Taxes</td><td>Swap</td><td>Profit</td></tr>
<tr align="right"><td>111</td><td>2026.07.01 10:00:00</td><td>buy</td><td>0.50</td><td>eurusd</td><td>1.08000</td><td>0.00000</td><td>0.00000</td><td>2026.07.01 12:00:00</td><td>1.08500</td><td>-3.50</td><td>0.00</td><td>0.00</td><td>250.00</td></tr>
<tr><td colspan="10"><b>Closed P/L:</b></td><td colspan="4">-250.00</td></tr>
<tr align="right"><td>114</td><td>&nbsp;</td><td>155.200</td></tr>
</table></body></html>`,
  `<html><body><table>
<tr><th>Time</th><th>Position</th><th>Symbol</th><th>Type</th><th>Volume</th><th>Price</th><th>S / L</th><th>T / P</th><th>Time</th><th>Price</th><th>Commission</th><th>Swap</th><th>Profit</th></tr>
<tr><td>2026.07.10 09:15:00</td><td>555</td><td>XAUUSD</td><td>buy</td><td>0.10</td><td>2400.50</td><td>0.00</td><td>0.00</td><td>2026.07.10 14:45:00</td><td>2410.00</td><td>-2.00</td><td>0.00</td><td>95.00</td></tr>
</table><table><tr><td>second</td></tr></table></body></html>`,
  `<TABLE border=1><TR class=x><TD colspan=2> a &amp; b </td><Th>x&#65;y</TH></Tr></TaBlE>`,
];

// Mixed-case tags, attributes, quirks the old regexes accepted (<thead>,
// <tdx>), malformed closes, bare brackets, entities and the non-ASCII letters
// that change length or fold onto ASCII under Unicode rules.
const TOKENS = [
  "<table>", "<TABLE border=1>", "<tablE", "</table>", "</TABLE>", "</table",
  "<tr>", "<TR class=x>", "<tr", "</tr>", "</Tr>", "</tr",
  "<td>", "<TD colspan=2>", "<td", "</td>", "</TD>", "<th>", "</th>", "</tH>",
  "<thead>", "</thead>", "<tdx>", "</t d>", "<t", "</t", "<", ">", "</",
  "&amp;", "&nbsp;", "&#65;", "&lt;", "a", " ", "\n", "1.08",
  "İ", "ſ", "K", "<b>", "</b>",
];

function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

describe("extractTables - identical output to the old regex parser", () => {
  it("matches on report-shaped fixtures", () => {
    for (const f of FIXTURES) expect(extractTables(f)).toEqual(oldExtractTables(f));
  });

  it("pins the mixed-case and attribute quirks", () => {
    expect(extractTables(FIXTURES[2])).toEqual([[["a & b", "xAy"]]]);
  });

  it("matches on 4,000 seeded generated inputs", () => {
    // Three in four inputs open a table, row or cell first and every other
    // input is up to 300 tokens long, so the row and cell scans (and nested
    // failures inside them) get exercised, not just empty-vs-empty compares.
    const PREFIXES = ["", "<table>", "<table><tr>", "<table><tr><td>"];
    const rand = lcg(0xf25);
    let nonEmpty = 0;
    for (let n = 0; n < 4000; n++) {
      const len = Math.floor(rand() * (n % 2 === 0 ? 60 : 300));
      let s = PREFIXES[n % PREFIXES.length];
      for (let i = 0; i < len; i++) s += TOKENS[Math.floor(rand() * TOKENS.length)];
      const got = extractTables(s);
      expect(got, JSON.stringify(s)).toEqual(oldExtractTables(s));
      if (got.length > 0) nonEmpty++;
    }
    // Guard against the generator silently degrading to [] vs [] compares
    // (781 of 4,000 are non-empty with this seed).
    expect(nonEmpty).toBeGreaterThan(500);
  });
});
