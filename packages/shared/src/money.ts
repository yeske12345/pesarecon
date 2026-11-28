/**
 * Monetary values are always integer minor units (for KES, cents).
 *
 * JavaScript `number` arithmetic is not used for financial calculations.
 * `bigint` is used because it is exact and maps to PostgreSQL BIGINT without
 * the precision limits of IEEE-754 doubles.
 */

export const SUPPORTED_CURRENCIES = ["KES"] as const;
export type CurrencyCode = (typeof SUPPORTED_CURRENCIES)[number];

export type MinorUnits = bigint;
/** JSON-safe integer representation of minor units. */
export type MinorUnitsJson = string;

export const MINOR_UNITS_ZERO: MinorUnits = 0n;
export const MINOR_UNITS_PER_MAJOR: MinorUnits = 100n;

/**
 * Parses a human-readable decimal amount into integer minor units without
 * floating-point arithmetic. Commas are accepted as thousands separators.
 *
 * Examples (KES):
 *   "1.00"      -> 100n
 *   "1,250.50"  -> 125050n
 *   "-3.5"      -> -350n
 */
export function parseMinorUnits(input: string): MinorUnits {
  const normalized = input.trim().replace(/,/g, "");
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(normalized);

  if (!match) {
    throw new Error("Invalid monetary amount. Use a decimal with at most two fractional digits.");
  }

  const sign = match[1] ?? "";
  const wholePart = match[2] ?? "0";
  const fractionPart = match[3] ?? "";
  const paddedFraction = fractionPart.padEnd(2, "0");

  const wholeMinor = BigInt(wholePart) * MINOR_UNITS_PER_MAJOR;
  const fractionMinor = paddedFraction.length > 0 ? BigInt(paddedFraction) : MINOR_UNITS_ZERO;
  const value = wholeMinor + fractionMinor;

  return sign === "-" ? -value : value;
}

/**
 * Formats integer minor units for display. This is presentation logic only;
 * callers must never use the formatted value for further calculations.
 */
export function formatMinorUnits(amountMinor: MinorUnits, currency: CurrencyCode = "KES"): string {
  const isNegative = amountMinor < MINOR_UNITS_ZERO;
  const absolute = isNegative ? -amountMinor : amountMinor;
  const major = absolute / MINOR_UNITS_PER_MAJOR;
  const minor = absolute % MINOR_UNITS_PER_MAJOR;

  const majorWithSeparators = major.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const minorPadded = minor.toString().padStart(2, "0");

  return `${isNegative ? "-" : ""}${currency} ${majorWithSeparators}.${minorPadded}`;
}

/** JSON-safe representation of minor units. Never send raw bigint to JSON. */
export function minorUnitsToJson(amountMinor: MinorUnits): MinorUnitsJson {
  return amountMinor.toString();
}

/** Parses the JSON-safe representation back into exact minor units. */
export function minorUnitsFromJson(value: MinorUnitsJson): MinorUnits {
  if (!/^-?\d+$/.test(value)) {
    throw new Error("Invalid minor-unit value. Expected an integer string.");
  }

  return BigInt(value);
}

/** Formats either canonical bigint money or its JSON integer-string form. */
export function formatMoneyMinorUnits(
  amountMinor: MinorUnits | MinorUnitsJson,
  currency: CurrencyCode = "KES"
): string {
  return formatMinorUnits(
    typeof amountMinor === "bigint" ? amountMinor : minorUnitsFromJson(amountMinor),
    currency
  );
}

export function isPositiveMinorUnits(amountMinor: MinorUnits): boolean {
  return amountMinor > MINOR_UNITS_ZERO;
}

export function assertPositiveMinorUnits(amountMinor: MinorUnits): void {
  if (!isPositiveMinorUnits(amountMinor)) {
    throw new Error("Monetary amount must be greater than zero.");
  }
}
