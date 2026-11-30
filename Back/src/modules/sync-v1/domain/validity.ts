export interface SyncV1Clock {
  now(): Date;
}

export const SYNC_V1_CLOCK = Symbol("SYNC_V1_CLOCK");

export const systemSyncClock: SyncV1Clock = { now: () => new Date() };

const CIVIL_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Parses a calendar date `YYYY-MM-DD` (validating real calendar days like leap years)
 * and returns both the UTC midnight Date (for Prisma `@db.Date`) and the end-of-day
 * instant in operational timezone UTC-4 (Bolivia, no DST).
 */
export function parseCivilDay(
  value: string,
): { dayDate: Date; expiresAt: Date } | null {
  const match = CIVIL_DAY.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  const expiresAt = new Date(`${value}T23:59:59.999-04:00`);
  return { dayDate: check, expiresAt };
}
