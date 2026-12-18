import Decimal from 'decimal.js';

Decimal.set({ precision: 20, rounding: Decimal.ROUND_HALF_UP });

/**
 * Converts rupees (number or string) to integer paise safely without IEEE-754 float errors.
 */
export function toPaise(amountRupees) {
  if (amountRupees === null || amountRupees === undefined || amountRupees === '') return 0;
  return new Decimal(amountRupees).mul(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();
}

/**
 * Converts integer paise to rupees (number with 2 decimal places).
 */
export function fromPaise(paise) {
  if (paise === null || paise === undefined) return 0;
  return new Decimal(paise).div(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
}

/**
 * Formats integer paise to localized currency string (default INR).
 */
export function formatCurrencyFromPaise(paise, currency = 'INR') {
  const value = fromPaise(paise);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

/**
 * Calculates percentage of integer paise, returning integer paise.
 */
export function percentOfPaise(basePaise, percent) {
  if (!basePaise || !percent) return 0;
  return new Decimal(basePaise)
    .mul(percent)
    .div(100)
    .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
    .toNumber();
}

/**
 * Prorates integer paise by (payableDays / totalDays), returning integer paise.
 */
export function proratePaise(monthlyPaise, payableDays, totalDays) {
  if (!monthlyPaise || !totalDays || payableDays <= 0) return 0;
  if (payableDays >= totalDays) return Math.round(monthlyPaise);
  return new Decimal(monthlyPaise)
    .mul(payableDays)
    .div(totalDays)
    .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
    .toNumber();
}
