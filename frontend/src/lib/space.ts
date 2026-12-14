// SPDX-License-Identifier: AGPL-3.0-or-later
import { ApiError } from '../api/client';

/** Backend detail code of an API error (e.g. "error.invite_self"), if any. */
export function apiErrorDetail(err: unknown): string | null {
  if (!(err instanceof ApiError)) return null;
  try {
    const body = JSON.parse(err.message) as { detail?: unknown };
    return typeof body.detail === 'string' ? body.detail : null;
  } catch {
    return null;
  }
}

/** The backend sends naive UTC datetimes (no « Z »): read them as UTC. */
export function parseUtc(value: string): Date {
  return new Date(/[zZ]|[+-]\d\d:\d\d$/.test(value) ? value : `${value}Z`);
}

/** Days left (rounded up) before an observer's grace period ends; 0 once it has ended. */
export function graceDaysLeft(graceUntil: string | null): number | null {
  if (!graceUntil) return null;
  const ms = parseUtc(graceUntil).getTime() - Date.now();
  if (Number.isNaN(ms)) return null;
  return Math.max(0, Math.ceil(ms / 86_400_000));
}
