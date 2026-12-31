# Position Size Calculator

A static, client-side calculator that sizes a trade from account risk and stop-loss distance.

![Desktop view of the Position Size Calculator](docs/screenshot-desktop.png)

![Phone view of the Position Size Calculator](docs/screenshot-phone.png)

## Formulas

1. Risk amount ($) = account balance × (account risk % / 100)
2. Stop-loss distance ($) = |entry − stop|
3. Adjusted stop distance = stop-loss distance × (1 + slippage % / 100)
4. Stop-loss distance (%) = (adjusted stop distance / entry) × 100
5. Position size (units) = risk amount / adjusted stop distance
6. Notional ($) = units × entry
7. Required margin ($) = notional / leverage

Leverage changes required margin. It does not change the cash lost if the stop is hit.

Losing-streak figures use compounding, not straight subtraction:

- Drawdown after `n` losses: `1 − (1 − r)^n`
- Gain needed to recover after 10 losses: `1 / (1 − r)^10 − 1`

Two previously listed figures were arithmetic approximations. At 2% risk, the gain needed to break even after 10 losses is 22.4%, not 25%. At 10% risk, the drawdown after 4 losses is −34.4%, not −36%.

## Run

```bash
npm install
npm run dev
npm test
npm run build
```

`npm run lint` typechecks the project. The GitHub Actions workflow runs install, lint, test, and build on push and pull request.

## Tech

Vite, vanilla TypeScript, and Vitest. Calculation logic lives in `src/calc.ts`, separate from the UI. Fonts are system fonts. The app makes no network calls at runtime.

## Disclaimer

This is an educational tool, not financial advice. It does not place trades, connect to a broker, or use live account data.

## Licence

MIT. Copyright 2026 Mateo Gonzalez. See [LICENSE](LICENSE).
