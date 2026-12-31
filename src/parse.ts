/**
 * Parse a locale-neutral decimal string.
 * Accepts "10000", "10000.5", "10,000.50", and "10000,5".
 * Returns null for blank input and NaN for malformed input.
 */
export function parseDecimal(raw: string): number | null {
  const trimmed = raw.trim().replace(/[\s_]/g, "");
  if (trimmed === "") {
    return null;
  }

  let normalized = trimmed.replace(/[.,]$/, "");
  if (normalized === "" || normalized === "-") {
    return Number.NaN;
  }

  const hasComma = normalized.includes(",");
  const hasDot = normalized.includes(".");

  if (hasComma && hasDot) {
    const lastComma = normalized.lastIndexOf(",");
    const lastDot = normalized.lastIndexOf(".");
    if (lastComma > lastDot) {
      normalized = normalized.replace(/\./g, "").replace(",", ".");
    } else {
      normalized = normalized.replace(/,/g, "");
    }
  } else if (hasComma) {
    const parts = normalized.split(",");
    const looksLikeThousands =
      parts.length > 1 &&
      parts.slice(1).every((part) => /^\d{3}$/.test(part)) &&
      /^-?\d{1,3}$/.test(parts[0] ?? "");
    normalized = looksLikeThousands
      ? parts.join("")
      : normalized.replace(",", ".");
  }

  if (!/^-?\d+(\.\d+)?$/.test(normalized) && !/^-?\.\d+$/.test(normalized)) {
    return Number.NaN;
  }

  const value = Number(normalized);
  return Number.isFinite(value) ? value : Number.NaN;
}

export function formatMoney(value: number): string {
  const sign = value < 0 ? "-" : "";
  const absolute = Math.abs(value);
  const [whole, fraction = "00"] = absolute.toFixed(2).split(".");
  const grouped = (whole ?? "0").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${sign}$${grouped}.${fraction}`;
}

export function formatUnits(value: number): string {
  if (!Number.isFinite(value)) {
    return "—";
  }
  const absolute = Math.abs(value);
  const digits = absolute >= 1000 ? 2 : absolute >= 1 ? 4 : 6;
  const formatted = value.toFixed(digits).replace(/\.?0+$/, "");
  const [whole, fraction] = formatted.split(".");
  const grouped = (whole ?? "0").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return fraction ? `${grouped}.${fraction}` : grouped;
}

export function formatPercent(value: number, digits = 2): string {
  if (!Number.isFinite(value)) {
    return "—";
  }
  return `${value.toFixed(digits)}%`;
}

export function formatSignedPercent(value: number, digits = 1): string {
  if (!Number.isFinite(value)) {
    return "—";
  }
  const formatted = Math.abs(value).toFixed(digits);
  if (value > 0) {
    return `+${formatted}%`;
  }
  if (value < 0) {
    return `−${formatted}%`;
  }
  return `${formatted}%`;
}

export function formatInputNumber(value: number, digits = 2): string {
  if (!Number.isFinite(value)) {
    return "";
  }
  return String(Number(value.toFixed(digits)));
}
