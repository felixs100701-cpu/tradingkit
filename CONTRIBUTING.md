# Contributing

Thanks for helping. Issues and pull requests are welcome.

## Setup

```sh
npm ci
npm run typecheck
npm test                       # needs Node.js 22.12 or newer
npm run build && npm run smoke # runs the README examples against dist/
```

## Ground rules

- **No runtime dependencies.** tradingkit ships as plain ESM without any. Please
  keep it that way.
- **Every change comes with a test** in `test/`.
- **Changed numbers are breaking changes.** Journals store what these functions
  return, so a new contract size changes historical PnL. Say so in the pull
  request.

## Adding a futures contract

1. Add the root to `FUTURES_SYMBOLS` in `src/futures.ts` with `exchange`,
   `tickSize`, `tickValue` and `contractSize`, plus `settlementCurrency` when it
   does not settle in USD.
2. Link the exchange's contract specification in the pull request.
3. The tests check `tickValue = tickSize x contractSize` for every entry. Add a
   test for anything unusual, such as a price quoted in cents or a non-USD
   settlement.

## Adding a CFD symbol or an alias

- **Contract size:** add the symbol to the matching group in
  `resolveLotMultiplier` (`src/pnl.ts`) and, if it is not quoted in USD, to
  `getInstrumentCurrency`. Link the broker's symbol specification.
- **Alias for grouping:** add it to `CANONICAL_ALIASES` in `src/symbols.ts`.

## MetaTrader report languages

German column names are mapped in `HEADER_ALIASES` (`src/metatrader.ts`). More
languages are welcome; please add a small HTML fixture to
`test/metatrader.test.ts`.

## Code style

TypeScript in strict mode, ES2022, ESM with `.js` suffixes on relative imports.
