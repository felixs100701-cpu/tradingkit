import { describe, it, expect } from "vitest";
import { looksLikeHtml, parseHtmlReport } from "../src/metatrader.js";

// Realistic MT4 "Save as Report" statement: meta rows, closed-trades header
// with duplicate Time/Price columns and "S / L" spacing, a colspan balance
// row, a summary row, then the repeated header of the "Open Trades" section.
const MT4_STATEMENT = `
<html><head><title>Statement: 12345 - Test</title></head><body>
<table border="1" cellspacing="0">
<tr><td colspan="14"><b>Account: 12345</b></td></tr>
<tr><td colspan="14"><b>Name: Test User</b></td></tr>
<tr align="center" bgcolor="#C0C0C0"><td>Ticket</td><td>Open Time</td><td>Type</td><td>Size</td><td>Item</td><td>Price</td><td>S / L</td><td>T / P</td><td>Close Time</td><td>Price</td><td>Commission</td><td>Taxes</td><td>Swap</td><td>Profit</td></tr>
<tr align="right"><td>111</td><td>2026.07.01 10:00:00</td><td>buy</td><td>0.50</td><td>eurusd</td><td>1.08000</td><td>0.00000</td><td>0.00000</td><td>2026.07.01 12:00:00</td><td>1.08500</td><td>-3.50</td><td>0.00</td><td>0.00</td><td>250.00</td></tr>
<tr align="right"><td>112</td><td>2026.07.02 09:00:00</td><td>sell</td><td>1.00</td><td>gbpusd</td><td>1.27000</td><td>0.00000</td><td>0.00000</td><td>2026.07.02 15:30:00</td><td>1.27500</td><td>-7.00</td><td>0.00</td><td>-1.20</td><td>-500.00</td></tr>
<tr align="right"><td>113</td><td>2026.07.03 08:00:00</td><td>balance</td><td colspan="11">Deposit</td></tr>
<tr><td colspan="10"><b>Closed P/L:</b></td><td colspan="4">-250.00</td></tr>
<tr><td colspan="14"><b>Open Trades:</b></td></tr>
<tr align="center" bgcolor="#C0C0C0"><td>Ticket</td><td>Open Time</td><td>Type</td><td>Size</td><td>Item</td><td>Price</td><td>S / L</td><td>T / P</td><td>&nbsp;</td><td>Price</td><td>Commission</td><td>Taxes</td><td>Swap</td><td>Profit</td></tr>
<tr align="right"><td>114</td><td>2026.07.05 11:00:00</td><td>buy</td><td>0.25</td><td>usdjpy</td><td>155.000</td><td>0.000</td><td>0.000</td><td>&nbsp;</td><td>155.200</td><td>-1.75</td><td>0.00</td><td>0.00</td><td>32.10</td></tr>
</table></body></html>`;

// MT5 report: "Positions" section with Symbol/Volume naming and duplicate
// Time columns, followed by the "Orders" section whose header must end the
// data block.
const MT5_REPORT = `
<html><body>
<table>
<tr><td colspan="13"><b>Trade History Report</b></td></tr>
<tr><td colspan="13"><b>Positions</b></td></tr>
<tr><th>Time</th><th>Position</th><th>Symbol</th><th>Type</th><th>Volume</th><th>Price</th><th>S / L</th><th>T / P</th><th>Time</th><th>Price</th><th>Commission</th><th>Swap</th><th>Profit</th></tr>
<tr><td>2026.07.10 09:15:00</td><td>555</td><td>XAUUSD</td><td>buy</td><td>0.10</td><td>2400.50</td><td>0.00</td><td>0.00</td><td>2026.07.10 14:45:00</td><td>2410.00</td><td>-2.00</td><td>0.00</td><td>95.00</td></tr>
<tr><td>2026.07.11 10:00:00</td><td>556</td><td>EURUSD</td><td>sell</td><td>0.50</td><td>1.09000</td><td>0.00</td><td>0.00</td><td>2026.07.11 11:30:00</td><td>1.08900</td><td>-3.50</td><td>-0.50</td><td>50.00</td></tr>
<tr><td colspan="13"><b>Orders</b></td></tr>
<tr><th>Open Time</th><th>Order</th><th>Symbol</th><th>Type</th><th>Volume</th><th>Price</th><th>S / L</th><th>T / P</th><th>Time</th><th>State</th><th>Comment</th></tr>
<tr><td>2026.07.10 09:14:58</td><td>777</td><td>XAUUSD</td><td>buy</td><td>0.10</td><td>2400.50</td><td>0.00</td><td>0.00</td><td>2026.07.10 09:15:00</td><td>filled</td><td></td></tr>
</table></body></html>`;

describe("looksLikeHtml", () => {
  it("recognizes MT4/MT5 report files", () => {
    expect(looksLikeHtml(MT4_STATEMENT)).toBe(true);
    expect(looksLikeHtml(MT5_REPORT)).toBe(true);
  });

  it("does not flag CSV text", () => {
    expect(looksLikeHtml("Symbol,Type,Open Price\nEURUSD,buy,1.08")).toBe(false);
  });
});

describe("parseHtmlReport - MT4 statement", () => {
  const { headers, rows } = parseHtmlReport(MT4_STATEMENT);

  it("finds the closed-trades header with duplicate Time/Price columns", () => {
    expect(headers).toHaveLength(14);
    expect(headers[4]).toBe("Item");
    expect(headers.filter((h) => h === "Price")).toHaveLength(2);
    expect(headers[6]).toBe("S / L");
  });

  it("collects only the closed-trade rows (balance/summary/open sections dropped)", () => {
    expect(rows).toHaveLength(2);
    expect(rows[0][4]).toBe("eurusd");
    expect(rows[0][13]).toBe("250.00");
    expect(rows[1][2]).toBe("sell");
    // The open trade (ticket 114) after the repeated header must NOT leak in.
    expect(rows.some((r) => r.includes("usdjpy"))).toBe(false);
  });
});

describe("parseHtmlReport - MT5 report", () => {
  const { headers, rows } = parseHtmlReport(MT5_REPORT);

  it("picks the Positions section over the Orders section", () => {
    expect(headers).toHaveLength(13);
    expect(headers[2]).toBe("Symbol");
    expect(headers[4]).toBe("Volume");
  });

  it("stops at the Orders header", () => {
    expect(rows).toHaveLength(2);
    expect(rows[0][2]).toBe("XAUUSD");
    expect(rows[1][3]).toBe("sell");
    expect(rows.some((r) => r.includes("777"))).toBe(false);
  });
});

// German-terminal MT5 report: localized headers (Zeit/Typ/Volumen/Kurs/
// Provision/Gewinn) must canonicalize to the English column names, so one row
// mapper handles reports from either terminal language.
const MT5_REPORT_DE = `
<html><body>
<table>
<tr><td colspan="13"><b>Handelshistorie-Report</b></td></tr>
<tr><td colspan="13"><b>Positionen</b></td></tr>
<tr><th>Zeit</th><th>Position</th><th>Symbol</th><th>Typ</th><th>Volumen</th><th>Kurs</th><th>S / L</th><th>T / P</th><th>Zeit</th><th>Kurs</th><th>Provision</th><th>Swap</th><th>Gewinn</th></tr>
<tr><td>2026.07.10 09:15:00</td><td>555</td><td>XAUUSD</td><td>Kauf</td><td>0.10</td><td>2400.50</td><td>0.00</td><td>0.00</td><td>2026.07.10 14:45:00</td><td>2410.00</td><td>-2.00</td><td>0.00</td><td>95.00</td></tr>
</table></body></html>`;

describe("parseHtmlReport - German MT5 report", () => {
  const { headers, rows } = parseHtmlReport(MT5_REPORT_DE);

  it("canonicalizes localized headers to the English column names", () => {
    expect(headers.filter((h) => h === "Time")).toHaveLength(2);
    expect(headers.filter((h) => h === "Price")).toHaveLength(2);
    expect(headers[3]).toBe("Type");
    expect(headers[4]).toBe("Volume");
    expect(headers[10]).toBe("Commission");
    expect(headers[12]).toBe("Profit");
    expect(headers[2]).toBe("Symbol");
  });

  it("keeps the data rows untouched (values stay German)", () => {
    expect(rows).toHaveLength(1);
    expect(rows[0][3]).toBe("Kauf");
    expect(rows[0][2]).toBe("XAUUSD");
  });
});

describe("parseHtmlReport - degenerate input", () => {
  it("returns empty for HTML without a trades table", () => {
    const { headers, rows } = parseHtmlReport("<html><body><p>hello</p><table><tr><td>a</td><td>b</td></tr></table></body></html>");
    expect(headers).toHaveLength(0);
    expect(rows).toHaveLength(0);
  });
});
