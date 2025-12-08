/**
 * Formatting utilities for reports.
 */
import dayjs from 'dayjs';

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

/**
 * Generate an Excel formula string for percentage with error guard.
 * Returns IFERROR(numerator/denom, 0) formula.
 */
export function asPercentFormula(numeratorRef: string, denomRef: string): string {
  return `IFERROR(${numeratorRef}/${denomRef},0)`;
}

/**
 * Format date range for Summary header (concise human-readable).
 */
export function fmtDateRange(start?: Date | null, end?: Date | null): string {
  if (!start && !end) {
    return 'All time';
  }

  const fmt = (d: Date) => dayjs(d).format('MMM D, YYYY');

  if (!start && end) {
    return `Until ${fmt(end)}`;
  }

  if (start && !end) {
    return `From ${fmt(start)}`;
  }

  return `${fmt(start!)} – ${fmt(end!)}`;
}

/**
 * Parse date string to Date object if valid.
 */
export function parseDate(dateStr?: string): Date | null {
  if (!dateStr) return null;
  const d = dayjs(dateStr);
  return d.isValid() ? d.toDate() : null;
}
