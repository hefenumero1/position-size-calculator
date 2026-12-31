import { describe, expect, it } from "vitest";
import {
  MESSAGES,
  adjustedStopDistance,
  breakEvenGainAfterLosses,
  calculatePosition,
  drawdownAfterLosses,
  notionalValue,
  positionSizeUnits,
  requiredMargin,
  riskAmountFromPercent,
  riskPercentFromAmount,
  stopDistance,
  stopDistancePercent,
  streakMatrix,
  type PositionInputs,
} from "./calc";
import {
  formatMoney,
  formatPercent,
  formatUnits,
  parseDecimal,
} from "./parse";

const baseLong: PositionInputs = {
  balance: 10_000,
  riskPercent: 1,
  entry: 100,
  stop: 95,
  leverage: 1,
  slippagePercent: 0,
  direction: "long",
};

describe("seven core formulas", () => {
  it("computes risk amount from balance and risk percent", () => {
    expect(riskAmountFromPercent(10_000, 1)).toBe(100);
    expect(riskPercentFromAmount(10_000, 250)).toBe(2.5);
  });

  it("computes stop-loss distance as the absolute entry-stop gap", () => {
    expect(stopDistance(100, 95)).toBe(5);
    expect(stopDistance(100, 105)).toBe(5);
  });

  it("widens stop distance by the slippage buffer", () => {
    expect(adjustedStopDistance(5, 0)).toBe(5);
    expect(adjustedStopDistance(5, 10)).toBeCloseTo(5.5);
  });

  it("expresses adjusted stop distance as a percent of entry", () => {
    expect(stopDistancePercent(5, 100)).toBe(5);
    expect(stopDistancePercent(5.5, 100)).toBeCloseTo(5.5);
  });

  it("sizes the position from cash risk divided by adjusted stop distance", () => {
    expect(positionSizeUnits(100, 5)).toBe(20);
  });

  it("computes notional as units times entry", () => {
    expect(notionalValue(20, 100)).toBe(2_000);
  });

  it("computes required margin as notional divided by leverage", () => {
    expect(requiredMargin(2_000, 1)).toBe(2_000);
    expect(requiredMargin(2_000, 5)).toBe(400);
  });

  it("wires the seven formulas together for a long trade", () => {
    const result = calculatePosition(baseLong);
    expect(result.canSize).toBe(true);
    expect(result.outputs).toEqual({
      riskAmount: 100,
      stopDistance: 5,
      adjustedStopDistance: 5,
      stopDistancePercent: 5,
      units: 20,
      notional: 2_000,
      requiredMargin: 2_000,
      cashRisked: 100,
      accountDrawdownPercent: 1,
    });
  });

  it("applies slippage before sizing the position", () => {
    const result = calculatePosition({ ...baseLong, slippagePercent: 10 });
    expect(result.outputs?.adjustedStopDistance).toBeCloseTo(5.5);
    expect(result.outputs?.units).toBeCloseTo(100 / 5.5);
    expect(result.outputs?.stopDistancePercent).toBeCloseTo(5.5);
  });
});

describe("direction and invalid stops", () => {
  it("accepts a long when the stop is below entry", () => {
    const result = calculatePosition(baseLong);
    expect(result.guardrails.some((item) => item.code === "invalid_stop")).toBe(
      false,
    );
    expect(result.outputs?.units).toBe(20);
  });

  it("rejects a long when the stop is above entry", () => {
    const result = calculatePosition({ ...baseLong, stop: 105 });
    expect(result.canSize).toBe(false);
    expect(result.outputs).toBeNull();
    expect(result.guardrails).toContainEqual({
      code: "invalid_stop",
      level: "error",
      message: MESSAGES.invalidStop,
    });
  });

  it("rejects a long when the stop equals entry", () => {
    const result = calculatePosition({ ...baseLong, stop: 100 });
    expect(result.canSize).toBe(false);
    expect(result.guardrails.some((item) => item.code === "invalid_stop")).toBe(
      true,
    );
  });

  it("accepts a short when the stop is above entry", () => {
    const result = calculatePosition({
      ...baseLong,
      direction: "short",
      stop: 105,
    });
    expect(result.canSize).toBe(true);
    expect(result.outputs?.stopDistance).toBe(5);
    expect(result.outputs?.units).toBe(20);
  });

  it("rejects a short when the stop is below entry", () => {
    const result = calculatePosition({
      ...baseLong,
      direction: "short",
      stop: 95,
    });
    expect(result.canSize).toBe(false);
    expect(result.guardrails).toContainEqual({
      code: "invalid_stop",
      level: "error",
      message: MESSAGES.invalidStop,
    });
  });
});

describe("guardrails", () => {
  it("warns when the stop is blank or zero", () => {
    for (const stop of [null, 0]) {
      const result = calculatePosition({ ...baseLong, stop });
      expect(result.canSize).toBe(false);
      expect(result.guardrails).toContainEqual({
        code: "no_stop",
        level: "warning",
        message: MESSAGES.noStop,
      });
    }
  });

  it("rejects zero or negative account, risk, and entry values", () => {
    expect(
      calculatePosition({ ...baseLong, balance: 0 }).guardrails.some(
        (item) => item.code === "invalid_balance",
      ),
    ).toBe(true);
    expect(
      calculatePosition({ ...baseLong, balance: -100 }).guardrails.some(
        (item) => item.code === "invalid_balance",
      ),
    ).toBe(true);
    expect(
      calculatePosition({ ...baseLong, riskPercent: 0 }).guardrails.some(
        (item) => item.code === "invalid_risk",
      ),
    ).toBe(true);
    expect(
      calculatePosition({ ...baseLong, riskPercent: -1 }).guardrails.some(
        (item) => item.code === "invalid_risk",
      ),
    ).toBe(true);
    expect(
      calculatePosition({ ...baseLong, entry: 0 }).guardrails.some(
        (item) => item.code === "invalid_entry",
      ),
    ).toBe(true);
    expect(
      calculatePosition({ ...baseLong, entry: -10 }).guardrails.some(
        (item) => item.code === "invalid_entry",
      ),
    ).toBe(true);
  });

  it("rejects a negative stop price", () => {
    const result = calculatePosition({ ...baseLong, stop: -1 });
    expect(result.canSize).toBe(false);
    expect(
      result.guardrails.some((item) => item.code === "invalid_stop_price"),
    ).toBe(true);
  });

  it("rejects risk above the 100% cap and warns above 10%", () => {
    const capped = calculatePosition({ ...baseLong, riskPercent: 100.1 });
    expect(capped.canSize).toBe(false);
    expect(capped.guardrails.some((item) => item.code === "risk_above_cap")).toBe(
      true,
    );

    const high = calculatePosition({ ...baseLong, riskPercent: 12 });
    expect(high.canSize).toBe(true);
    expect(high.guardrails.some((item) => item.code === "high_risk")).toBe(true);
  });

  it("rejects leverage outside 1x–100x and negative slippage", () => {
    expect(
      calculatePosition({ ...baseLong, leverage: 0 }).guardrails.some(
        (item) => item.code === "invalid_leverage",
      ),
    ).toBe(true);
    expect(
      calculatePosition({ ...baseLong, leverage: 101 }).guardrails.some(
        (item) => item.code === "invalid_leverage",
      ),
    ).toBe(true);
    expect(
      calculatePosition({ ...baseLong, slippagePercent: -0.5 }).guardrails.some(
        (item) => item.code === "invalid_slippage",
      ),
    ).toBe(true);
  });

  it("warns when notional exceeds the account and errors when margin does", () => {
    const leveraged = calculatePosition({
      ...baseLong,
      stop: 99.5,
      leverage: 5,
    });
    expect(leveraged.outputs?.notional).toBeGreaterThan(10_000);
    expect(leveraged.outputs?.requiredMargin).toBeLessThanOrEqual(10_000);
    expect(
      leveraged.guardrails.some(
        (item) => item.code === "position_exceeds_account",
      ),
    ).toBe(true);
    expect(
      leveraged.guardrails.some((item) => item.code === "insufficient_margin"),
    ).toBe(false);

    const underfunded = calculatePosition({
      ...baseLong,
      riskPercent: 10,
      stop: 99,
      leverage: 1,
    });
    expect(underfunded.outputs?.requiredMargin).toBeGreaterThan(10_000);
    expect(underfunded.guardrails).toContainEqual({
      code: "insufficient_margin",
      level: "error",
      message: MESSAGES.insufficientMargin,
    });
  });
});

describe("losing-streak matrix", () => {
  it("uses the compounding drawdown and break-even formulas", () => {
    expect(drawdownAfterLosses(2, 10)).toBeCloseTo(1 - 0.98 ** 10, 12);
    expect(breakEvenGainAfterLosses(2, 10)).toBeCloseTo(1 / 0.98 ** 10 - 1, 12);
    expect(drawdownAfterLosses(10, 4)).toBeCloseTo(1 - 0.9 ** 4, 12);
  });

  it("corrects the 2% break-even figure to 22.4%", () => {
    const gain = breakEvenGainAfterLosses(2, 10) * 100;
    expect(gain).toBeCloseTo(22.388, 3);
    expect(Number(gain.toFixed(1))).toBe(22.4);
    expect(Number(gain.toFixed(1))).not.toBe(25);
  });

  it("corrects the 10% four-loss drawdown to -34.4%", () => {
    const drawdown = drawdownAfterLosses(10, 4) * 100;
    expect(drawdown).toBeCloseTo(34.39, 2);
    expect(Number(drawdown.toFixed(1))).toBe(34.4);
    expect(Number(drawdown.toFixed(1))).not.toBe(36);
  });

  it("builds every matrix row from the same formulas", () => {
    const rows = streakMatrix();
    expect(rows.map((row) => row.riskPercent)).toEqual([1, 2, 5, 10]);
    for (const row of rows) {
      expect(row.drawdownAfter4).toBeCloseTo(
        drawdownAfterLosses(row.riskPercent, 4),
        12,
      );
      expect(row.drawdownAfter10).toBeCloseTo(
        drawdownAfterLosses(row.riskPercent, 10),
        12,
      );
      expect(row.breakEvenGain).toBeCloseTo(
        breakEvenGainAfterLosses(row.riskPercent, 10),
        12,
      );
    }
  });

  it("keeps a 10-loss streak near 4.9% when risk is 0.5%", () => {
    expect(drawdownAfterLosses(0.5, 10) * 100).toBeCloseTo(4.889, 3);
  });
});

describe("parsing and formatting", () => {
  it("parses locale-neutral decimal input", () => {
    expect(parseDecimal("10000")).toBe(10_000);
    expect(parseDecimal("10000.5")).toBe(10_000.5);
    expect(parseDecimal("10,000.50")).toBe(10_000.5);
    expect(parseDecimal("1,5")).toBe(1.5);
    expect(parseDecimal("10.")).toBe(10);
    expect(parseDecimal("")).toBeNull();
    expect(Number.isNaN(parseDecimal("abc"))).toBe(true);
  });

  it("formats money, units, and percents for display", () => {
    expect(formatMoney(2000)).toBe("$2,000.00");
    expect(formatUnits(20)).toBe("20");
    expect(formatPercent(5)).toBe("5.00%");
  });
});
