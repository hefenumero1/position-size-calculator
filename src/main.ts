import "./styles.css";
import {
  CONSERVATIVE_RISK_PERCENT,
  calculatePosition,
  drawdownAfterLosses,
  riskAmountFromPercent,
  riskPercentFromAmount,
  streakMatrix,
  type Direction,
  type RiskMode,
} from "./calc";
import {
  formatInputNumber,
  formatMoney,
  formatPercent,
  formatSignedPercent,
  formatUnits,
  parseDecimal,
} from "./parse";

interface FormState {
  balance: string;
  riskPercent: string;
  riskAmount: string;
  riskMode: RiskMode;
  direction: Direction;
  entry: string;
  stop: string;
  leverage: string;
  slippage: string;
}

const state: FormState = {
  balance: "10000",
  riskPercent: "1",
  riskAmount: "100",
  riskMode: "percent",
  direction: "long",
  entry: "100",
  stop: "95",
  leverage: "1",
  slippage: "0",
};

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) {
  throw new Error("App root not found");
}

app.innerHTML = `
  <header class="header">
    <p class="kicker">Risk-first sizing</p>
    <h1>Position Size Calculator</h1>
    <p class="lede">Stop-loss distance sets the position. Leverage changes margin, not the cash you stand to lose.</p>
  </header>
  <div class="layout">
    <section class="panel" aria-labelledby="inputs-heading">
      <h2 id="inputs-heading">Trade inputs</h2>
      <div id="banners"></div>
      <form class="fields" id="calc-form" novalidate>
        <div>
          <label for="balance">Account balance ($)</label>
          <input id="balance" name="balance" type="text" inputmode="decimal" autocomplete="off" />
        </div>
        <div>
          <div class="risk-head">
            <span class="field-label" id="risk-label">Account risk</span>
            <div class="risk-toggle" role="group" aria-labelledby="risk-label">
              <button type="button" data-risk-mode="percent" aria-pressed="true">%</button>
              <button type="button" data-risk-mode="amount" aria-pressed="false">$</button>
            </div>
          </div>
          <input id="risk" name="risk" type="text" inputmode="decimal" autocomplete="off" aria-labelledby="risk-label" />
          <p class="derived" id="risk-derived"></p>
        </div>
        <div>
          <span class="field-label" id="direction-label">Direction</span>
          <div class="segmented" role="group" aria-labelledby="direction-label">
            <button type="button" data-direction="long" aria-pressed="true">Long</button>
            <button type="button" data-direction="short" aria-pressed="false">Short</button>
          </div>
        </div>
        <div class="row-2">
          <div>
            <label for="entry">Entry price ($)</label>
            <input id="entry" name="entry" type="text" inputmode="decimal" autocomplete="off" />
          </div>
          <div>
            <label for="stop">Stop-loss price ($)</label>
            <input id="stop" name="stop" type="text" inputmode="decimal" autocomplete="off" />
          </div>
        </div>
        <div>
          <label for="leverage">Leverage</label>
          <div class="leverage-row">
            <input id="leverage-slider" type="range" min="1" max="100" step="1" />
            <input id="leverage" name="leverage" type="text" inputmode="numeric" autocomplete="off" />
          </div>
        </div>
        <details>
          <summary>Advanced settings</summary>
          <div class="advanced-body">
            <label for="slippage">Slippage buffer (%)</label>
            <input id="slippage" name="slippage" type="text" inputmode="decimal" autocomplete="off" />
          </div>
        </details>
      </form>
      <div class="results" id="results" aria-live="polite"></div>
    </section>
    <aside class="panel" aria-labelledby="streak-heading">
      <h2 id="streak-heading">The math of surviving losing streaks</h2>
      <p class="muted">Drawdown after consecutive losses uses compounding: 1 − (1 − r)<sup>n</sup>. The gain needed to recover a 10-loss streak is 1 / (1 − r)<sup>10</sup> − 1.</p>
      <div class="matrix-wrap">
        <table class="matrix" id="streak-matrix">
          <thead>
            <tr>
              <th>Risk</th>
              <th>4 losses</th>
              <th>10 losses</th>
              <th>Break-even</th>
            </tr>
          </thead>
          <tbody></tbody>
        </table>
      </div>
      <p class="tip" id="survival-tip"></p>
    </aside>
  </div>
  <footer class="footer">
    <p class="disclaimer">Educational tool only. This is not financial advice, and it does not place trades or use live account data.</p>
  </footer>
`;

const balanceInput = requiredInput("#balance");
const riskInput = requiredInput("#risk");
const entryInput = requiredInput("#entry");
const stopInput = requiredInput("#stop");
const leverageInput = requiredInput("#leverage");
const leverageSlider = requiredInput("#leverage-slider");
const slippageInput = requiredInput("#slippage");
const riskDerived = requiredElement("#risk-derived");
const banners = requiredElement("#banners");
const results = requiredElement("#results");
const matrixBody = requiredElement("#streak-matrix tbody");
const survivalTip = requiredElement("#survival-tip");

function requiredInput(selector: string): HTMLInputElement {
  const element = document.querySelector<HTMLInputElement>(selector);
  if (!element) {
    throw new Error(`Missing input ${selector}`);
  }
  return element;
}

function requiredElement(selector: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(selector);
  if (!element) {
    throw new Error(`Missing element ${selector}`);
  }
  return element;
}

function readNumber(raw: string): number | null {
  return parseDecimal(raw);
}

function isBad(value: number | null): boolean {
  return value !== null && Number.isNaN(value);
}

function syncRiskFromBalance(): void {
  const balance = readNumber(state.balance);
  if (balance === null || Number.isNaN(balance) || balance <= 0) {
    return;
  }
  if (state.riskMode === "percent") {
    const riskPercent = readNumber(state.riskPercent);
    if (riskPercent === null || Number.isNaN(riskPercent)) {
      return;
    }
    state.riskAmount = formatInputNumber(
      riskAmountFromPercent(balance, riskPercent),
    );
    return;
  }
  const riskAmount = readNumber(state.riskAmount);
  if (riskAmount === null || Number.isNaN(riskAmount)) {
    return;
  }
  state.riskPercent = formatInputNumber(
    riskPercentFromAmount(balance, riskAmount),
    4,
  );
}

function syncPressedStates(): void {
  document
    .querySelectorAll<HTMLButtonElement>("[data-risk-mode]")
    .forEach((button) => {
      button.setAttribute(
        "aria-pressed",
        String(button.dataset.riskMode === state.riskMode),
      );
    });
  document
    .querySelectorAll<HTMLButtonElement>("[data-direction]")
    .forEach((button) => {
      button.setAttribute(
        "aria-pressed",
        String(button.dataset.direction === state.direction),
      );
    });
}

function renderMatrix(activeRisk: number | null): void {
  matrixBody.innerHTML = streakMatrix()
    .map((row) => {
      const active =
        activeRisk !== null &&
        Number.isFinite(activeRisk) &&
        Math.abs(activeRisk - row.riskPercent) < 0.001;
      return `<tr class="${active ? "active" : ""}">
        <td>${row.riskPercent}%</td>
        <td>${formatSignedPercent(-row.drawdownAfter4 * 100)}</td>
        <td>${formatSignedPercent(-row.drawdownAfter10 * 100)}</td>
        <td>${formatSignedPercent(row.breakEvenGain * 100)}</td>
      </tr>`;
    })
    .join("");

  const conservativeDrawdown =
    drawdownAfterLosses(CONSERVATIVE_RISK_PERCENT, 10) * 100;
  survivalTip.textContent = `Scaling risk down to 0.5% per trade keeps a 10-trade losing streak near a ${conservativeDrawdown.toFixed(1)}% drawdown.`;
}

function renderOutputs(): void {
  syncPressedStates();

  const balance = readNumber(state.balance);
  const riskPercent = readNumber(state.riskPercent);
  const riskAmount =
    balance !== null &&
    !Number.isNaN(balance) &&
    riskPercent !== null &&
    !Number.isNaN(riskPercent)
      ? riskAmountFromPercent(balance, riskPercent)
      : null;

  riskDerived.textContent =
    state.riskMode === "percent"
      ? riskAmount === null
        ? "Cash risk updates from balance and percent."
        : `Cash risk ${formatMoney(riskAmount)}`
      : riskPercent === null || Number.isNaN(riskPercent)
        ? "Percent risk updates from balance and cash amount."
        : `Account risk ${formatPercent(riskPercent)}`;

  const entry = readNumber(state.entry);
  const stop = readNumber(state.stop);
  const leverage = readNumber(state.leverage);
  const slippage = readNumber(state.slippage);

  if (
    [balance, riskPercent, entry, stop, leverage, slippage].some(isBad) ||
    balance === null ||
    riskPercent === null ||
    leverage === null ||
    slippage === null
  ) {
    banners.innerHTML = `<p class="banner error">Enter valid numbers for balance, risk, leverage, and slippage.</p>`;
    results.innerHTML = "";
    renderMatrix(riskPercent);
    return;
  }

  const result = calculatePosition({
    balance,
    riskPercent,
    entry,
    stop,
    leverage,
    slippagePercent: slippage,
    direction: state.direction,
  });

  banners.innerHTML = result.guardrails
    .map(
      (item) =>
        `<p class="banner ${item.level}" data-guardrail="${item.code}">${item.message}</p>`,
    )
    .join("");

  if (!result.outputs) {
    results.innerHTML = `<p class="muted">Position size appears when the inputs describe a valid trade.</p>`;
    renderMatrix(riskPercent);
    return;
  }

  const marginClass = result.guardrails.some(
    (item) => item.code === "insufficient_margin",
  )
    ? "metric danger"
    : "metric emphasis";

  results.innerHTML = `
    <div class="primary">
      <div class="metric emphasis">
        <div class="label">Position size (units)</div>
        <div class="value" data-output="units">${formatUnits(result.outputs.units)}</div>
      </div>
      <div class="metric emphasis">
        <div class="label">Notional</div>
        <div class="value" data-output="notional">${formatMoney(result.outputs.notional)}</div>
      </div>
      <div class="${marginClass}">
        <div class="label">Required margin</div>
        <div class="value" data-output="margin">${formatMoney(result.outputs.requiredMargin)}</div>
      </div>
    </div>
    <div class="breakdown">
      <div class="metric">
        <div class="label">Total cash risked</div>
        <div class="value" data-output="cash">${formatMoney(result.outputs.cashRisked)}</div>
      </div>
      <div class="metric">
        <div class="label">Distance to stop</div>
        <div class="value" data-output="stop-pct">${formatPercent(result.outputs.stopDistancePercent)}</div>
      </div>
      <div class="metric">
        <div class="label">Account drawdown if stopped</div>
        <div class="value" data-output="drawdown">${formatPercent(result.outputs.accountDrawdownPercent)}</div>
      </div>
    </div>
  `;

  renderMatrix(riskPercent);
}

function fillInitialValues(): void {
  balanceInput.value = state.balance;
  riskInput.value = state.riskPercent;
  entryInput.value = state.entry;
  stopInput.value = state.stop;
  leverageInput.value = state.leverage;
  leverageSlider.value = state.leverage;
  slippageInput.value = state.slippage;
}

function bind(): void {
  balanceInput.addEventListener("input", () => {
    state.balance = balanceInput.value;
    syncRiskFromBalance();
    renderOutputs();
  });

  riskInput.addEventListener("input", () => {
    if (state.riskMode === "percent") {
      state.riskPercent = riskInput.value;
    } else {
      state.riskAmount = riskInput.value;
    }
    syncRiskFromBalance();
    renderOutputs();
  });

  entryInput.addEventListener("input", () => {
    state.entry = entryInput.value;
    renderOutputs();
  });

  stopInput.addEventListener("input", () => {
    state.stop = stopInput.value;
    renderOutputs();
  });

  leverageInput.addEventListener("input", () => {
    state.leverage = leverageInput.value;
    const parsed = readNumber(state.leverage);
    if (parsed !== null && Number.isFinite(parsed)) {
      leverageSlider.value = String(Math.min(100, Math.max(1, parsed)));
    }
    renderOutputs();
  });

  leverageSlider.addEventListener("input", () => {
    state.leverage = leverageSlider.value;
    leverageInput.value = state.leverage;
    renderOutputs();
  });

  slippageInput.addEventListener("input", () => {
    state.slippage = slippageInput.value;
    renderOutputs();
  });

  document
    .querySelectorAll<HTMLButtonElement>("[data-risk-mode]")
    .forEach((button) => {
      button.addEventListener("click", () => {
        const mode = button.dataset.riskMode;
        if (mode !== "percent" && mode !== "amount") {
          return;
        }
        state.riskMode = mode;
        riskInput.value =
          mode === "percent" ? state.riskPercent : state.riskAmount;
        renderOutputs();
      });
    });

  document
    .querySelectorAll<HTMLButtonElement>("[data-direction]")
    .forEach((button) => {
      button.addEventListener("click", () => {
        const direction = button.dataset.direction;
        if (direction === "long" || direction === "short") {
          state.direction = direction;
          renderOutputs();
        }
      });
    });
}

fillInitialValues();
bind();
renderOutputs();
