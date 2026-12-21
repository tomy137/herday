// SPDX-License-Identifier: AGPL-3.0-or-later
import type { TFunction } from 'i18next';
import { ApiError } from '../api/client';
import { parseDate, today } from './date-utils';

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

/** « 3 novembre 2026 (6 semaines) »: a date and the time elapsed since. `t`: space namespace. */
export function sinceText(t: TFunction, language: string, iso: string): string {
  const date = parseDate(iso).toLocaleDateString(language, { day: 'numeric', month: 'long', year: 'numeric' });
  const days = Math.round((today().getTime() - parseDate(iso).getTime()) / 86_400_000);
  if (days < 1) return date;
  const [unit, count] =
    days < 14 ? ['days', days] : days < 61 ? ['weeks', Math.floor(days / 7)] : ['months', Math.floor(days / 30.4)];
  return `${date} (${t(`elapsed.${unit}`, { count: count as number })})`;
}
