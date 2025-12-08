/**
 * Formatting utilities for reports.
 */

/**
 * Calculate percentage safely, returning "—" when denominator is 0.
 */
export function safePercent(
  numer: number,
  denom: number,
  decimals = 1
): string {
  if (denom === 0) {
    return '—';
  }
  return ((numer / denom) * 100).toFixed(decimals) + '%';
}

/**
 * Format date range for display.
 * - Both missing: "All time"
 * - One missing: show only the provided side
 * - Both present: "YYYY-MM-DD → YYYY-MM-DD"
 */
export function formatRange(from?: string, to?: string): string {
  if (!from && !to) {
    return 'All time';
  }

  if (!from) {
    return `Until ${to}`;
  }

  if (!to) {
    return `From ${from}`;
  }

  return `${from} → ${to}`;
}

