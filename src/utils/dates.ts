import dayjs from 'dayjs';

export interface DateRange {
  start: Date | null;
  end: Date | null;
}

/**
 * Parse optional from/to date strings into Date objects.
 * - `from` is inclusive (start of day)
 * - `to` is inclusive (end of day at 23:59:59.999)
 */
export function parseRange(from?: string, to?: string): DateRange {
  const start = from ? dayjs(from).startOf('day').toDate() : null;
  const end = to ? dayjs(to).endOf('day').toDate() : null;

  return { start, end };
}

/**
 * Build a MongoDB date range filter.
 * Returns {} if no bounds provided.
 */
export function rangeMatch(
  field: string = 'createdAt',
  range: DateRange
): Record<string, unknown> {
  const { start, end } = range;

  if (!start && !end) {
    return {};
  }

  const condition: Record<string, Date> = {};

  if (start) {
    condition.$gte = start;
  }

  if (end) {
    condition.$lt = end;
  }

  return { [field]: condition };
}

