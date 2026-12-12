/**
 * Money is stored as integer paise so totals never suffer floating-point error
 * (₹1499.50 × 3 = 449850 paise = ₹4498.50 exactly).
 */
export function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * 100);
}

export function paiseToRupees(paise: number): number {
  return paise / 100;
}

/** True when the amount has at most two decimal places (e.g. 10.12 but not 10.123). */
export function hasAtMostTwoDecimals(rupees: number): boolean {
  return Math.abs(rupees * 100 - Math.round(rupees * 100)) < 1e-6;
}
