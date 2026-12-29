export const DEFAULT_RESULT_TTL_HOURS = 48;
export const MIN_RESULT_TTL_HOURS = 24;
export const MAX_RESULT_TTL_HOURS = 72;
export const DEFAULT_RESULT_DAILY_CAP = 300;

export function parseResultTtlHours(value: string | undefined): number {
  const raw = value?.trim();
  if (!raw) return DEFAULT_RESULT_TTL_HOURS;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return DEFAULT_RESULT_TTL_HOURS;
  return Math.min(MAX_RESULT_TTL_HOURS, Math.max(MIN_RESULT_TTL_HOURS, Math.round(parsed)));
}

export function parseResultDailyCap(value: string | undefined): number {
  const raw = value?.trim();
  if (!raw) return DEFAULT_RESULT_DAILY_CAP;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 1) return DEFAULT_RESULT_DAILY_CAP;
  return Math.floor(parsed);
}

export function getResultTtlHours(): number {
  return parseResultTtlHours(process.env.RESULT_TTL_HOURS);
}

export function getResultDailyCap(): number {
  return parseResultDailyCap(process.env.RESULT_DAILY_CAP);
}

/** Awal hari UTC untuk perhitungan kuota harian hasil. */
export function startOfUtcDay(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}
