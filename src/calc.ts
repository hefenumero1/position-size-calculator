export type Direction = "long" | "short";
export type RiskMode = "percent" | "amount";
export type GuardrailLevel = "error" | "warning";

export const MAX_RISK_PERCENT = 100;
export const HIGH_RISK_WARNING_PERCENT = 10;
export const MIN_LEVERAGE = 1;
export const MAX_LEVERAGE = 100;
export const STREAK_RISK_PERCENTS = [1, 2, 5, 10] as const;
export const CONSERVATIVE_RISK_PERCENT = 0.5;

export const MESSAGES = {
  invalidStop:
    "Stop Loss must be below Entry for Longs, or above Entry for Shorts.",
  insufficientMargin:
    "Insufficient Account Balance. Increase leverage or decrease your account risk percentage to execute this trade size.",
  noStop:
    "WARNING: Trading without a stop-loss exposes 100% of your allocated capital to liquidation risk.",
  invalidBalance: "Account balance must be greater than zero.",
  invalidRisk: "Account risk must be greater than zero.",
  riskAboveCap: "Account risk cannot exceed 100% of the account.",
  highRisk:
    "Risk above 10% per trade compounds quickly across a losing streak.",
  invalidEntry: "Entry price must be greater than zero.",
  invalidStopPrice: "Stop-loss price cannot be negative.",
  invalidLeverage: "Leverage must be between 1x and 100x.",
  invalidSlippage: "Slippage buffer cannot be negative.",
  positionExceedsAccount:
    "Position notional exceeds account balance. Required margin depends on leverage.",
} as const;

export interface PositionInputs {
  balance: number;
  riskPercent: number;
  entry: number | null;
  stop: number | null;
  leverage: number;
  slippagePercent: number;
  direction: Direction;
}

export interface PositionOutputs {
  riskAmount: number;
  stopDistance: number;
  adjustedStopDistance: number;
  stopDistancePercent: number;
  units: number;
  notional: number;
  requiredMargin: number;
  cashRisked: number;
  accountDrawdownPercent: number;
}

export interface Guardrail {
  code: string;
  level: GuardrailLevel;
  message: string;
}

export interface CalculationResult {
  outputs: PositionOutputs | null;
  guardrails: Guardrail[];
  canSize: boolean;
}

export interface StreakRow {
  riskPercent: number;
  drawdownAfter4: number;
  drawdownAfter10: number;
  breakEvenGain: number;
}

export function riskAmountFromPercent(
  balance: number,
  riskPercent: number,
): number {
  return balance * (riskPercent / 100);
}

export function riskPercentFromAmount(
  balance: number,
  riskAmount: number,
): number {
  if (balance === 0) {
    return Number.NaN;
  }
  return (riskAmount / balance) * 100;
}

export function stopDistance(entry: number, stop: number): number {
  return Math.abs(entry - stop);
}

export function adjustedStopDistance(
  distance: number,
  slippagePercent: number,
): number {
  return distance * (1 + slippagePercent / 100);
}

export function stopDistancePercent(
  adjustedDistance: number,
  entry: number,
): number {
  return (adjustedDistance / entry) * 100;
}

export function positionSizeUnits(
  riskAmount: number,
  adjustedDistance: number,
): number {
  return riskAmount / adjustedDistance;
}

export function notionalValue(units: number, entry: number): number {
  return units * entry;
}

export function requiredMargin(notional: number, leverage: number): number {
  return notional / leverage;
}

export function drawdownAfterLosses(
  riskPercent: number,
  losses: number,
): number {
  const risk = riskPercent / 100;
  return 1 - (1 - risk) ** losses;
}

export function breakEvenGainAfterLosses(
  riskPercent: number,
  losses: number,
): number {
  const remaining = (1 - riskPercent / 100) ** losses;
  return 1 / remaining - 1;
}

export function streakMatrix(): StreakRow[] {
  return STREAK_RISK_PERCENTS.map((riskPercent) => ({
    riskPercent,
    drawdownAfter4: drawdownAfterLosses(riskPercent, 4),
    drawdownAfter10: drawdownAfterLosses(riskPercent, 10),
    breakEvenGain: breakEvenGainAfterLosses(riskPercent, 10),
  }));
}

export function isStopValid(
  direction: Direction,
  entry: number,
  stop: number,
): boolean {
  switch (direction) {
    case "long":
      return stop < entry;
    case "short":
      return stop > entry;
    default: {
      const exhaustive: never = direction;
      return exhaustive;
    }
  }
}

function push(
  guardrails: Guardrail[],
  code: string,
  level: GuardrailLevel,
  message: string,
): void {
  guardrails.push({ code, level, message });
}

export function calculatePosition(inputs: PositionInputs): CalculationResult {
  const guardrails: Guardrail[] = [];
  const {
    balance,
    riskPercent,
    entry,
    stop,
    leverage,
    slippagePercent,
    direction,
  } = inputs;

  if (!Number.isFinite(balance) || balance <= 0) {
    push(guardrails, "invalid_balance", "error", MESSAGES.invalidBalance);
  }

  if (!Number.isFinite(riskPercent) || riskPercent <= 0) {
    push(guardrails, "invalid_risk", "error", MESSAGES.invalidRisk);
  } else if (riskPercent > MAX_RISK_PERCENT) {
    push(guardrails, "risk_above_cap", "error", MESSAGES.riskAboveCap);
  } else if (riskPercent > HIGH_RISK_WARNING_PERCENT) {
    push(guardrails, "high_risk", "warning", MESSAGES.highRisk);
  }

  if (entry === null || !Number.isFinite(entry) || entry <= 0) {
    push(guardrails, "invalid_entry", "error", MESSAGES.invalidEntry);
  }

  if (stop === null || stop === 0) {
    push(guardrails, "no_stop", "warning", MESSAGES.noStop);
  } else if (!Number.isFinite(stop) || stop < 0) {
    push(guardrails, "invalid_stop_price", "error", MESSAGES.invalidStopPrice);
  }

  if (
    !Number.isFinite(leverage) ||
    leverage < MIN_LEVERAGE ||
    leverage > MAX_LEVERAGE
  ) {
    push(guardrails, "invalid_leverage", "error", MESSAGES.invalidLeverage);
  }

  if (!Number.isFinite(slippagePercent) || slippagePercent < 0) {
    push(guardrails, "invalid_slippage", "error", MESSAGES.invalidSlippage);
  }

  const hasBlockingInputError = guardrails.some(
    (item) => item.level === "error",
  );
  const missingStop = stop === null || stop === 0;

  if (
    !hasBlockingInputError &&
    !missingStop &&
    entry !== null &&
    stop !== null &&
    !isStopValid(direction, entry, stop)
  ) {
    push(guardrails, "invalid_stop", "error", MESSAGES.invalidStop);
  }

  const canSize =
    guardrails.every((item) => item.level !== "error") &&
    !missingStop &&
    entry !== null &&
    stop !== null;

  if (!canSize || entry === null || stop === null) {
    return { outputs: null, guardrails, canSize: false };
  }

  const riskAmount = riskAmountFromPercent(balance, riskPercent);
  const distance = stopDistance(entry, stop);
  const adjusted = adjustedStopDistance(distance, slippagePercent);

  if (adjusted <= 0) {
    push(guardrails, "invalid_stop", "error", MESSAGES.invalidStop);
    return { outputs: null, guardrails, canSize: false };
  }

  const units = positionSizeUnits(riskAmount, adjusted);
  const notional = notionalValue(units, entry);
  const margin = requiredMargin(notional, leverage);
  const outputs: PositionOutputs = {
    riskAmount,
    stopDistance: distance,
    adjustedStopDistance: adjusted,
    stopDistancePercent: stopDistancePercent(adjusted, entry),
    units,
    notional,
    requiredMargin: margin,
    cashRisked: riskAmount,
    accountDrawdownPercent: riskPercent,
  };

  if (notional > balance) {
    push(
      guardrails,
      "position_exceeds_account",
      "warning",
      MESSAGES.positionExceedsAccount,
    );
  }

  if (margin > balance) {
    push(
      guardrails,
      "insufficient_margin",
      "error",
      MESSAGES.insufficientMargin,
    );
  }

  return { outputs, guardrails, canSize: true };
}
